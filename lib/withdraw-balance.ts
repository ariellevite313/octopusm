/**
 * Gains d'un wallet et solde retirable. Un seul calcul pour l'affichage (/api/balance), la demande de retrait
 * et le paiement automatique des ambassadeurs : les trois montants ne peuvent plus être différents.
 */
import { allRows } from "@/lib/supabase/all-rows";

export type Money = "usdc" | "clawdtrust";
export type BalanceParts = { predictions: number; referrals: number; updown: number; pools: number; refunds: number; withdrawn: number; available: number };

const isClt = (t: string | null | undefined) => t === "clawdtrust" || t === "clt";
const isWin = (s: string) => ["win", "claimed", "paid"].includes(s);
/** 5 % de frais de retrait sur les gains de pools (affichés nets dans /api/pools/winnings) */
const netPool = (v: number) => Math.floor(v * 0.95 * 1_000_000) / 1_000_000;

/** Lit tout et lève une erreur si une lecture échoue : un retrait manquant ne doit jamais gonfler le solde. */
export async function walletBalances(admin: unknown, wallet: string): Promise<Record<Money, BalanceParts>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any;
  type Row = Record<string, unknown>;
  const [pred, comm, updown, pools, withdrawn, refunds] = await Promise.all([
    allRows<Row>(() => db.from("prediction_history_with_status").select("id, token, net_reward, result_status").eq("wallet_address", wallet).order("id")),
    allRows<Row>(() => db.from("referral_commissions").select("id, amount_usdc, amount_clt").eq("referrer_wallet", wallet).order("id")),
    // « refunded » : mise rendue (égalité, prix introuvable, un seul camp) ; payout porte le montant rendu
    allRows<Row>(() => db.from("updown_bets").select("*").eq("wallet_address", wallet).in("status", ["won", "claimed", "paid", "refunded"]).order("id")),
    allRows<Row>(() => db.from("mutuel_bets").select("id, token, payout_amount").eq("wallet_address", wallet).not("payout_amount", "is", null).order("id")),
    allRows<Row>(() => db.from("withdrawal_requests").select("id, token, amount").eq("wallet_address", wallet).in("status", ["paid", "pending", "approved"]).order("id")),
    // Paiements rendus (marché fermé). Table absente avant la migration 20270152 : aucun remboursement
    allRows<Row>(() => db.from("balance_refunds").select("tx_id, token, amount").eq("wallet_address", wallet).order("tx_id"))
      .catch((e: Error) => { if (/does not exist|schema cache/i.test(e.message)) return [] as Row[]; throw e; }),
  ]);
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const of = (money: Money): BalanceParts => {
    const mine = (t: unknown, fallback = false) => (money === "usdc" ? t === "usdc" || (fallback && !t) : isClt(t as string));
    const sum = (rows: Row[], pick: (r: Row) => number) => rows.reduce((s, r) => s + pick(r), 0);
    const p = {
      predictions: sum(pred, (r) => (isWin(String(r.result_status)) && mine(r.token) ? n(r.net_reward) : 0)),
      referrals: sum(comm, (r) => n(money === "usdc" ? r.amount_usdc : r.amount_clt)),
      updown: sum(updown, (r) => (mine(r.token, true) ? n(r.payout) : 0)),
      pools: sum(pools, (r) => (mine(r.token, true) ? netPool(n(r.payout_amount)) : 0)),
      refunds: sum(refunds, (r) => (mine(r.token) ? n(r.amount) : 0)),
      withdrawn: sum(withdrawn, (r) => (mine(r.token) ? n(r.amount) : 0)),
    };
    return { ...p, available: Math.max(0, p.predictions + p.referrals + p.updown + p.pools + p.refunds - p.withdrawn) };
  };
  return { usdc: of("usdc"), clawdtrust: of("clawdtrust") };
}

export async function availableWithdrawBalance(admin: unknown, wallet: string, token: Money): Promise<number> {
  return (await walletBalances(admin, wallet))[token].available;
}
