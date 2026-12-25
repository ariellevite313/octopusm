/**
 * GET /api/cron/warren-cashback : envoie le cashback $WARREN en attente (à lancer toutes les heures).
 * 1. Prend les personnes qui ont au moins 100 $ de volume en attente.
 * 2. Rachète les $WARREN nécessaires avec le SOL du wallet cashback (WARREN_CASHBACK_SECRET), via Jupiter.
 * 3. Envoie à chacun sa part, puis marque les lignes payées et prévient la personne.
 * Sans WARREN_CASHBACK_SECRET, rien n'est envoyé : le cashback continue de s'accumuler.
 * Sécurisé par CRON_SECRET (Authorization: Bearer …).
 */
import { NextResponse } from "next/server";
import bs58 from "bs58";
import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { createAdminClient } from "@/lib/supabase/server";
import { allRows } from "@/lib/supabase/all-rows";
import { claimRows } from "@/lib/supabase/claim-rows";
import { cronDenied } from "@/lib/auth/cron";
import { rateHit } from "@/lib/rate-limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { swapTransaction } from "@/lib/swap/jupiter";
import { SOL_MINT } from "@/lib/swap/core";
import { WARREN_MINT } from "@/lib/warren";
import { assertSafeServerSwap } from "@/lib/swap/server-sign-guard";
import { CASHBACK_MIN_NEW_ACCOUNT_USD, CASHBACK_MIN_VOLUME_USD } from "@/lib/warren-cashback";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_WALLETS = 40;         // par passage
const PER_TX = 6;               // transferts par transaction
const SOL_RESERVE = 0.02;       // SOL gardé pour les frais réseau et l'ouverture des comptes
const MAX_RUN_USD = Number(process.env.CASHBACK_MAX_RUN_USD ?? 200); // plafond par passage (limite les dégâts en cas de bug)
const MAX_PRICE_GAP = 0.02;     // écart max entre le prix du rachat et le prix de référence

type Row = { id: string; wallet: string; volume_usd: number; cashback_usd: number };

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  const secret = process.env.WARREN_CASHBACK_SECRET;
  if (!secret) return NextResponse.json({ ok: true, skipped: "WARREN_CASHBACK_SECRET not set, cashback keeps accruing" });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const conn = solanaConnection();
  const payer = Keypair.fromSecretKey(bs58.decode(secret));
  const mint = new PublicKey(WARREN_MINT);

  // Un seul passage à la fois (verrou partagé entre serveurs, ~2 min)
  if (!(await rateHit("cron:warren-cashback", 1, 115_000))) return NextResponse.json({ ok: true, skipped: "already running" });

  // 0. Envois restés « sending » (confirmation perdue, coupure) : on relit la chaîne avant tout nouvel envoi
  {
    const rows = await allRows<{ id: string; wallet: string; warren_amount: number | null; payout_sig: string | null; claimed_at: string | null }>(
      () => db.from("warren_cashback").select("id, wallet, warren_amount, payout_sig, claimed_at").eq("status", "sending").order("id"));
    const sigs = [...new Set(rows.map((r) => r.payout_sig).filter(Boolean))] as string[];
    for (let k = 0; k < sigs.length; k += 200) {
      const part = sigs.slice(k, k + 200);
      const st = await conn.getSignatureStatuses(part, { searchTransactionHistory: true }).catch(() => null);
      if (!st) continue;
      for (let i = 0; i < part.length; i++) {
        const v = st.value[i];
        const ids = rows.filter((r) => r.payout_sig === part[i]);
        if (v && !v.err && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) {
          await db.from("warren_cashback").update({ status: "paid", paid_at: new Date().toISOString() }).eq("payout_sig", part[i]).eq("status", "sending");
          // La personne est prévenue aussi quand la confirmation arrive en retard
          const got = new Map<string, number>();
          for (const r of ids) got.set(r.wallet, (got.get(r.wallet) ?? 0) + Number(r.warren_amount ?? 0));
          for (const [wallet, amount] of got) if (amount > 0) await db.from("notifications").insert({ wallet, kind: "warren", actor: payer.publicKey.toBase58(), ref: part[i], data: { amount, cashback: true, sig: part[i] } }).then(() => {}, () => {});
        } else if (v?.err || (!v && ids.every((r) => r.claimed_at && Date.now() - Date.parse(r.claimed_at) > 10 * 60_000))) {
          // Échec on-chain, ou introuvable 10 min après (blockhash expiré) : rien n'est parti, on remet en attente
          await db.from("warren_cashback").update({ status: "pending", payout_sig: null, claimed_at: null, warren_amount: null }).eq("payout_sig", part[i]).eq("status", "sending");
        }
      }
    }
  }

  // 1. Qui est prêt à être payé
  const pending = await allRows<Row>(() => db.from("warren_cashback").select("id, wallet, volume_usd, cashback_usd").eq("status", "pending").order("id"));
  const byWallet = new Map<string, { ids: string[]; usd: number; vol: number }>();
  for (const r of pending) {
    const w = byWallet.get(r.wallet) ?? { ids: [], usd: 0, vol: 0 };
    w.ids.push(r.id); w.usd += Number(r.cashback_usd); w.vol += Number(r.volume_usd);
    byWallet.set(r.wallet, w);
  }
  const mintInfo = await conn.getAccountInfo(mint);
  if (!mintInfo) return NextResponse.json({ error: "WARREN mint not found" }, { status: 500 });
  const program = mintInfo.owner, decimals = mintInfo.data[44];

  let ready = [...byWallet.entries()].filter(([, w]) => w.vol >= CASHBACK_MIN_VOLUME_USD && w.usd > 0);
  // Pas encore de compte $WARREN : on attend un montant qui vaut l'ouverture du compte
  const atas = ready.map(([wallet]) => getAssociatedTokenAddressSync(mint, new PublicKey(wallet), true, program));
  const infos = atas.length ? await conn.getMultipleAccountsInfo(atas) : [];
  ready = ready.filter(([, w], k) => infos[k] || w.usd >= CASHBACK_MIN_NEW_ACCOUNT_USD).sort((a, b) => b[1].usd - a[1].usd).slice(0, MAX_WALLETS);
  if (!ready.length) return NextResponse.json({ ok: true, paid: 0 });
  const totalUsd = ready.reduce((n, [, w]) => n + w.usd, 0);
  if (totalUsd > MAX_RUN_USD) return NextResponse.json({ error: "Run above CASHBACK_MAX_RUN_USD, check before paying", totalUsd }, { status: 409 });

  // 2. Rachat des $WARREN avec le SOL du wallet cashback
  const prices = await jupTokens([SOL_MINT, WARREN_MINT]);
  const solPrice = prices.get(SOL_MINT)?.usdPrice;
  if (!solPrice || !prices.get(WARREN_MINT)?.usdPrice) return NextResponse.json({ error: "No price right now" }, { status: 503 });
  const srcAta = getAssociatedTokenAddressSync(mint, payer.publicKey, true, program);
  const before = BigInt((await conn.getTokenAccountBalance(srcAta).catch(() => null))?.value.amount ?? "0");
  // $WARREN déjà dans le wallet (envoi précédent interrompu) : on les utilise avant de racheter
  const needed = BigInt(Math.floor((totalUsd / prices.get(WARREN_MINT)!.usdPrice!) * 10 ** decimals));
  let bought = needed;
  let swapSig: string | null = null;
  if (before < needed) {
    const lamports = Math.floor((totalUsd / solPrice) * 1e9);
    const bal = await conn.getBalance(payer.publicKey);
    if (bal < lamports + SOL_RESERVE * 1e9) return NextResponse.json({ error: "Cashback wallet needs more SOL", needSol: (lamports / 1e9 + SOL_RESERVE).toFixed(4), haveSol: (bal / 1e9).toFixed(4) }, { status: 409 });
    const swap = await swapTransaction({ inputMint: SOL_MINT, outputMint: WARREN_MINT, amount: String(lamports), slippageBps: 100 }, 0, payer.publicKey.toBase58());
    const vtx = VersionedTransaction.deserialize(Buffer.from(swap.tx, "base64"));
    // Transaction construite par Jupiter : simulée et vérifiée avant que la clé du wallet cashback ne la signe
    try { await assertSafeServerSwap(conn, vtx, payer.publicKey, BigInt(lamports), [srcAta]); }
    catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Unsafe swap" }, { status: 409 }); }
    vtx.sign([payer]);
    swapSig = await conn.sendRawTransaction(vtx.serialize(), { maxRetries: 3 });
    await conn.confirmTransaction({ signature: swapSig, blockhash: vtx.message.recentBlockhash, lastValidBlockHeight: swap.lastValidBlockHeight }, "confirmed");
    const after = BigInt((await conn.getTokenAccountBalance(srcAta)).value.amount);
    bought = after - before;
    if (bought <= 0n) return NextResponse.json({ error: "Buyback returned nothing", swapSig }, { status: 500 });
    // Prix obtenu trop loin du prix de référence (rachat pris en sandwich) : on garde les $WARREN et on n'envoie pas
    const paid = (lamports / 1e9) * solPrice, got = (Number(bought) / 10 ** decimals) * prices.get(WARREN_MINT)!.usdPrice!;
    if (got < paid * (1 - MAX_PRICE_GAP)) console.warn("[warren-cashback] buyback below reference price", { paid, got, swapSig });
    bought = after < needed ? after : needed; // on n'envoie jamais plus que ce qui est dû
  }

  // 3. Envoi, par petits groupes ; chacun reçoit sa part du rachat
  const results: { wallet: string; amount: number; sig: string }[] = [];
  for (let k = 0; k < ready.length; k += PER_TX) {
    const group = ready.slice(k, k + PER_TX);
    const tx = new Transaction();
    const parts = group.map(([wallet, w]) => {
      const raw = (bought * BigInt(Math.floor((w.usd / totalUsd) * 1e9))) / 1_000_000_000n;
      const dest = new PublicKey(wallet);
      const ata = getAssociatedTokenAddressSync(mint, dest, true, program);
      tx.add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, dest, mint, program));
      tx.add(createTransferCheckedInstruction(srcAta, mint, ata, payer.publicKey, raw, decimals, [], program));
      return { wallet, w, raw };
    });
    try {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      tx.feePayer = payer.publicKey; tx.recentBlockhash = blockhash; tx.sign(payer);
      const sig = bs58.encode(tx.signature!);
      // On réserve les lignes AVANT d'envoyer : si une seule n'est plus « pending », ce groupe n'est pas envoyé
      // Chaque ligne garde déjà sa part du montant : il n'est pas perdu si la confirmation arrive en retard
      let claimed = 0, asked = 0;
      for (const { w, raw } of parts) {
        asked += w.ids.length;
        claimed += await claimRows(db, "warren_cashback", w.ids, { status: "sending", payout_sig: sig, claimed_at: new Date().toISOString(), warren_amount: Number(raw) / 10 ** decimals / w.ids.length }, (q) => q.eq("status", "pending"));
      }
      if (claimed !== asked) {
        // Un autre passage les a prises : on rend celles qu'on a réservées
        await db.from("warren_cashback").update({ status: "pending", payout_sig: null, claimed_at: null, warren_amount: null }).eq("payout_sig", sig).eq("status", "sending");
        continue;
      }
      await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
      // En cas d'erreur ici, les lignes restent « sending » : le passage suivant relit la signature (étape 0)
      await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      await db.from("warren_cashback").update({ status: "paid", paid_at: new Date().toISOString() }).eq("payout_sig", sig).eq("status", "sending");
      for (const { wallet, raw } of parts) {
        const amount = Number(raw) / 10 ** decimals;
        await db.from("notifications").insert({ wallet, kind: "warren", actor: payer.publicKey.toBase58(), ref: sig, data: { amount, cashback: true, sig } }).then(() => {}, () => {});
        results.push({ wallet, amount, sig });
      }
    } catch (e) {
      console.error("[warren-cashback] send", e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ ok: true, swapSig, totalUsd: +totalUsd.toFixed(4), paid: results.length });
}
