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
import { cronDenied } from "@/lib/auth/cron";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { swapTransaction } from "@/lib/swap/jupiter";
import { SOL_MINT } from "@/lib/swap/core";
import { WARREN_MINT } from "@/lib/warren";
import { CASHBACK_MIN_NEW_ACCOUNT_USD, CASHBACK_MIN_VOLUME_USD } from "@/lib/warren-cashback";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_WALLETS = 40;         // par passage
const PER_TX = 6;               // transferts par transaction
const SOL_RESERVE = 0.02;       // SOL gardé pour les frais réseau et l'ouverture des comptes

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

  // 1. Qui est prêt à être payé
  const { data } = await db.from("warren_cashback").select("id, wallet, volume_usd, cashback_usd").eq("status", "pending").limit(20000);
  const byWallet = new Map<string, { ids: string[]; usd: number; vol: number }>();
  for (const r of (data ?? []) as Row[]) {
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
    const swap = await swapTransaction({ inputMint: SOL_MINT, outputMint: WARREN_MINT, amount: String(lamports), slippageBps: 300 }, 0, payer.publicKey.toBase58());
    const vtx = VersionedTransaction.deserialize(Buffer.from(swap.tx, "base64"));
    vtx.sign([payer]);
    swapSig = await conn.sendRawTransaction(vtx.serialize(), { maxRetries: 3 });
    await conn.confirmTransaction({ signature: swapSig, blockhash: vtx.message.recentBlockhash, lastValidBlockHeight: swap.lastValidBlockHeight }, "confirmed");
    const after = BigInt((await conn.getTokenAccountBalance(srcAta)).value.amount);
    bought = after - before;
    if (bought <= 0n) return NextResponse.json({ error: "Buyback returned nothing", swapSig }, { status: 500 });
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
      const sig = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
      await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      const now = new Date().toISOString();
      for (const { wallet, w, raw } of parts) {
        const amount = Number(raw) / 10 ** decimals;
        // Chaque ligne garde sa part du montant envoyé
        for (const id of w.ids) await db.from("warren_cashback").update({ status: "paid", payout_sig: sig, paid_at: now, warren_amount: amount / w.ids.length }).eq("id", id).eq("status", "pending");
        await db.from("notifications").insert({ wallet, kind: "warren", actor: payer.publicKey.toBase58(), data: { amount, cashback: true } }).then(() => {}, () => {});
        results.push({ wallet, amount, sig });
      }
    } catch (e) {
      console.error("[warren-cashback] send", e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ ok: true, swapSig, totalUsd: +totalUsd.toFixed(4), paid: results.length });
}
