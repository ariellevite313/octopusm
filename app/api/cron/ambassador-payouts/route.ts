/**
 * GET /api/cron/ambassador-payouts : paie automatiquement les ambassadeurs en USDC (Solana), à lancer toutes les heures.
 * 1. Prend les gains de parrainage pas encore payés des ambassadeurs actifs (trade_rewards, kind = referral).
 * 2. Pour chacun : paie le plus petit entre ces gains et son solde retirable (rien n'est payé deux fois),
 *    au moins 1 $ (2 $ s'il faut ouvrir son compte USDC). Les wallets 0x (Arc) et ceux qui ont un retrait en cours attendent.
 * 3. Envoie les USDC depuis le wallet de paiement (AMBASSADOR_PAYOUT_SECRET), note le retrait comme payé et prévient la personne.
 * Sans AMBASSADOR_PAYOUT_SECRET, rien n'est envoyé : les gains restent dans le solde, retirables comme avant.
 * Sécurisé par CRON_SECRET (Authorization: Bearer …).
 */
import { NextResponse } from "next/server";
import bs58 from "bs58";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { createAdminClient } from "@/lib/supabase/server";
import { cronDenied } from "@/lib/auth/cron";
import { rateHit } from "@/lib/rate-limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { USDC_MINT } from "@/lib/swap/core";
import { availableWithdrawBalance } from "@/lib/withdraw-balance";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PER_TX = 6;
const MIN_USD = 1, MIN_NEW_ACCOUNT_USD = 2;
const MAX_RUN_USD = Number(process.env.AMBASSADOR_PAYOUT_MAX_RUN_USD ?? 500); // plafond par passage (limite les dégâts en cas de bug)
const isSol = (w: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);

type Reward = { id: string; beneficiary: string; amount_usdc: number };

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  const secret = process.env.AMBASSADOR_PAYOUT_SECRET;
  if (!secret) return NextResponse.json({ ok: true, skipped: "AMBASSADOR_PAYOUT_SECRET not set, rewards stay withdrawable" });
  if (!(await rateHit("cron:ambassador-payouts", 1, 115_000))) return NextResponse.json({ ok: true, skipped: "already running" });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const conn = solanaConnection();
  const payer = Keypair.fromSecretKey(bs58.decode(secret));
  const mint = new PublicKey(USDC_MINT);
  const srcAta = getAssociatedTokenAddressSync(mint, payer.publicKey, true, TOKEN_PROGRAM_ID);

  // 0. Envois restés « sending » : on relit la chaîne avant tout nouvel envoi
  {
    const { data: sending } = await db.from("trade_rewards").select("id, beneficiary, payout_sig, claimed_at").eq("payout_status", "sending").limit(5000);
    const rows = (sending ?? []) as { id: string; beneficiary: string; payout_sig: string; claimed_at: string | null }[];
    const sigs = [...new Set(rows.map((r) => r.payout_sig).filter(Boolean))];
    for (let k = 0; k < sigs.length; k += 200) {
      const part = sigs.slice(k, k + 200);
      const st = await conn.getSignatureStatuses(part, { searchTransactionHistory: true }).catch(() => null);
      if (!st) continue;
      for (let i = 0; i < part.length; i++) {
        const v = st.value[i];
        const ids = rows.filter((r) => r.payout_sig === part[i]).map((r) => r.id);
        if (v && !v.err && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) {
          await db.from("trade_rewards").update({ payout_status: "paid", paid_at: new Date().toISOString() }).in("id", ids).eq("payout_status", "sending");
          await db.from("withdrawal_requests").update({ status: "paid", paid_at: new Date().toISOString() }).eq("paid_tx", part[i]).eq("status", "approved");
        } else if (v?.err || (!v && rows.filter((r) => r.payout_sig === part[i]).every((r) => r.claimed_at && Date.now() - Date.parse(r.claimed_at) > 10 * 60_000))) {
          // Échec ou introuvable 10 min après : rien n'est parti, on remet en attente
          await db.from("trade_rewards").update({ payout_status: null, payout_sig: null, claimed_at: null }).in("id", ids).eq("payout_status", "sending");
          await db.from("withdrawal_requests").delete().eq("paid_tx", part[i]).eq("status", "approved").eq("reviewed_by", "auto");
        }
      }
    }
  }

  // 1. Gains pas encore payés des ambassadeurs actifs
  const { data: ambs } = await db.from("ambassadors").select("wallet").eq("active", true);
  const active = new Set(((ambs ?? []) as { wallet: string }[]).map((a) => a.wallet).filter(isSol));
  if (!active.size) return NextResponse.json({ ok: true, paid: 0 });
  const { data: unpaid } = await db.from("trade_rewards").select("id, beneficiary, amount_usdc").eq("kind", "referral").is("payout_status", null).in("beneficiary", [...active]).limit(20000);
  const byWallet = new Map<string, { ids: string[]; owed: number }>();
  for (const r of (unpaid ?? []) as Reward[]) {
    const w = byWallet.get(r.beneficiary) ?? { ids: [], owed: 0 };
    w.ids.push(r.id); w.owed += Number(r.amount_usdc) || 0;
    byWallet.set(r.beneficiary, w);
  }

  // 2. Combien payer à chacun
  const ready: { wallet: string; ids: string[]; pay: number }[] = [];
  for (const [wallet, w] of byWallet) {
    const { data: open } = await db.from("withdrawal_requests").select("id").eq("wallet_address", wallet).eq("token", "usdc").in("status", ["pending", "approved"]).limit(1);
    if (open?.length) continue; // un retrait est déjà en cours : l'admin le traite d'abord
    const avail = await availableWithdrawBalance(db, wallet, "usdc").catch(() => 0);
    const pay = Math.floor(Math.min(w.owed, avail) * 100) / 100;
    if (pay < MIN_USD) continue;
    ready.push({ wallet, ids: w.ids, pay });
  }
  if (!ready.length) return NextResponse.json({ ok: true, paid: 0 });
  const atas = ready.map((r) => getAssociatedTokenAddressSync(mint, new PublicKey(r.wallet), true, TOKEN_PROGRAM_ID));
  const infos = await conn.getMultipleAccountsInfo(atas);
  const list = ready.filter((r, k) => infos[k] || r.pay >= MIN_NEW_ACCOUNT_USD).sort((a, b) => b.pay - a.pay);
  const total = list.reduce((n, r) => n + r.pay, 0);
  if (!list.length) return NextResponse.json({ ok: true, paid: 0 });
  if (total > MAX_RUN_USD) return NextResponse.json({ error: "Run above AMBASSADOR_PAYOUT_MAX_RUN_USD, check before paying", total }, { status: 409 });
  const have = Number((await conn.getTokenAccountBalance(srcAta).catch(() => null))?.value.uiAmount ?? 0);
  if (have < total) return NextResponse.json({ error: "Payout wallet needs more USDC", need: total.toFixed(2), have: have.toFixed(2) }, { status: 409 });

  // 3. Envoi par petits groupes
  const results: { wallet: string; usd: number; sig: string }[] = [];
  for (let k = 0; k < list.length; k += PER_TX) {
    const group = list.slice(k, k + PER_TX);
    const tx = new Transaction();
    for (const r of group) {
      const dest = new PublicKey(r.wallet);
      const ata = getAssociatedTokenAddressSync(mint, dest, true, TOKEN_PROGRAM_ID);
      tx.add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, dest, mint, TOKEN_PROGRAM_ID));
      tx.add(createTransferCheckedInstruction(srcAta, mint, ata, payer.publicKey, BigInt(Math.round(r.pay * 1e6)), 6, [], TOKEN_PROGRAM_ID));
    }
    try {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      tx.feePayer = payer.publicKey; tx.recentBlockhash = blockhash; tx.sign(payer);
      const sig = bs58.encode(tx.signature!);
      // On réserve les gains AVANT d'envoyer : si un seul n'est plus libre, ce groupe n'est pas envoyé
      const ids = group.flatMap((r) => r.ids);
      const { data: claimed } = await db.from("trade_rewards").update({ payout_status: "sending", payout_sig: sig, claimed_at: new Date().toISOString() }).in("id", ids).is("payout_status", null).select("id");
      if ((claimed ?? []).length !== ids.length) {
        await db.from("trade_rewards").update({ payout_status: null, payout_sig: null, claimed_at: null }).eq("payout_sig", sig);
        continue;
      }
      // Le retrait est noté tout de suite (approuvé) : le solde baisse avant l'envoi, donc pas de double retrait
      const now = new Date().toISOString();
      const { error: wErr } = await db.from("withdrawal_requests").insert(group.map((r) => ({ wallet_address: r.wallet, token: "usdc", amount: r.pay, status: "approved", reviewed_by: "auto", reviewed_at: now, paid_tx: sig })));
      if (wErr) {
        await db.from("trade_rewards").update({ payout_status: null, payout_sig: null, claimed_at: null }).eq("payout_sig", sig);
        continue;
      }
      await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
      // En cas d'erreur ici, tout reste « sending » / « approved » : le passage suivant relit la signature (étape 0)
      await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      await db.from("trade_rewards").update({ payout_status: "paid", paid_at: new Date().toISOString() }).eq("payout_sig", sig).eq("payout_status", "sending");
      await db.from("withdrawal_requests").update({ status: "paid", paid_at: new Date().toISOString() }).eq("paid_tx", sig).eq("status", "approved");
      for (const r of group) {
        await db.from("notifications").insert({ wallet: r.wallet, kind: "payout", actor: payer.publicKey.toBase58(), ref: sig, data: { usd: r.pay, sig, ambassador: true } }).then(() => {}, () => {});
        results.push({ wallet: r.wallet, usd: r.pay, sig });
      }
    } catch (e) {
      console.error("[ambassador-payouts] send", e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ ok: true, total: +total.toFixed(2), paid: results.length });
}
