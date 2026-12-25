/**
 * Cashback en $WARREN sur le trading : 10 % des frais encaissés par OM sur chaque trade Solana confirmé.
 *  - chaque trade ajoute une ligne « pending » (une seule fois par transaction) ;
 *  - le paiement automatique (cron) envoie les $WARREN dès que la personne a fait au moins 100 $ d'achats/ventes ;
 *  - les $WARREN sont rachetés avec du SOL du wallet cashback (alimenté par les frais), puis envoyés.
 * Le cashback reste toujours plus petit que les frais payés : faire de faux trades coûte plus qu'il ne rapporte.
 */
import { allRows } from "@/lib/supabase/all-rows";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const CASHBACK_SHARE_OF_FEE = 0.1;
/** Volume minimum (en $) avant le premier envoi */
export const CASHBACK_MIN_VOLUME_USD = 100;
/** Si la personne n'a pas encore de compte $WARREN, on attend au moins ce montant (l'ouverture du compte coûte ~0,002 SOL à OM) */
export const CASHBACK_MIN_NEW_ACCOUNT_USD = 1;

const isSol = (w: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);

export async function accrueWarrenCashback(db: Db, t: { txId: string; trader: string; volumeUsd: number; feeUsd: number }) {
  if (!isSol(t.trader) || !(t.feeUsd > 0)) return;
  const cashback = Math.round(t.feeUsd * CASHBACK_SHARE_OF_FEE * 1e6) / 1e6;
  await db.from("warren_cashback").upsert(
    { tx_id: t.txId, wallet: t.trader, volume_usd: t.volumeUsd, fee_usd: t.feeUsd, cashback_usd: cashback },
    { onConflict: "tx_id", ignoreDuplicates: true },
  ).then(() => {}, () => {});
}

/** Cashback d'une personne : en attente (en $ et volume) et déjà reçu (en $WARREN) */
export async function cashbackOf(db: Db, wallet: string) {
  const rows = await allRows<{ status: string; volume_usd: number; cashback_usd: number; warren_amount: number | null }>(
    () => db.from("warren_cashback").select("id, status, volume_usd, cashback_usd, warren_amount").eq("wallet", wallet).order("id"));
  let pendingUsd = 0, pendingVolume = 0, paidWarren = 0;
  for (const r of rows) {
    if (r.status === "pending" || r.status === "sending") { pendingUsd += Number(r.cashback_usd); pendingVolume += Number(r.volume_usd); }
    else paidWarren += Number(r.warren_amount ?? 0);
  }
  return { pendingUsd, pendingVolume, paidWarren };
}
