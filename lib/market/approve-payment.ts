/**
 * Validation d'une mise par un admin (paiement déjà vérifié sur la chaîne). Une seule règle pour les deux écrans admin.
 *  - la mise n'est créée qu'une fois, même avec deux clics ou deux admins ;
 *  - si quelque chose échoue, le paiement revient « en attente » au lieu de disparaître ;
 *  - le résultat est déjà connu : la mise de prédiction reçoit ce résultat, la mise de pool est rendue.
 */
import { FEE_RATE, computeReward } from "@/lib/market/betting";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Payment = any;
export type ApproveResult = { ok: true; created: "prediction" | "pool" | null; refunded?: boolean } | { ok: false; status: number; error: string };

export async function approvePayment(db: Db, payment: Payment, adminWallet: string | null): Promise<ApproveResult> {
  const now = new Date().toISOString();
  const { data: locked, error: lockErr } = await db.from("payments")
    .update({ status: "approved", reviewed_at: now, reviewed_by_wallet: adminWallet })
    .eq("id", payment.id).eq("status", "pending").select("id");
  if (lockErr) return { ok: false, status: 500, error: lockErr.message };
  if (!locked?.length) return { ok: false, status: 409, error: "Payment already reviewed" };

  const undo = async (status: number, error: string): Promise<ApproveResult> => {
    await db.from("payments").update({ status: "pending", reviewed_at: null, reviewed_by_wallet: null }).eq("id", payment.id).eq("status", "approved");
    return { ok: false, status, error };
  };

  if (payment.tx_signature) {
    const { data: dup } = await db.from("payments").select("id").eq("tx_signature", payment.tx_signature).eq("status", "approved").neq("id", payment.id).limit(1);
    if (dup?.length) return undo(409, "This transaction has already been approved");
  }
  if (!payment.market_id || !payment.selection_id) return { ok: true, created: null };
  if (payment.flow === "prediction") return prediction(db, payment, now, undo);
  if (payment.flow === "pool_prediction") return pool(db, payment, undo);
  return { ok: true, created: null };
}

type Undo = (status: number, error: string) => Promise<ApproveResult>;

async function prediction(db: Db, payment: Payment, now: string, undo: Undo): Promise<ApproveResult> {
  const { data: market } = await db.from("prediction_markets").select("options, is_resolved, resolution_outcome_id, resolved_at").eq("id", payment.market_id).maybeSingle();
  if (!market) return undo(404, "Market not found");
  const options = (typeof market.options === "string" ? JSON.parse(market.options) : market.options) ?? [];
  const option = options.find((o: { id: string }) => o.id === payment.selection_id);
  if (!option) return undo(400, "Invalid option");

  const { data: existing } = await db.from("prediction_history").select("id").eq("payment_reference", payment.payment_reference).eq("wallet_address", payment.user_wallet).limit(1);
  if (existing?.length) return { ok: true, created: null };

  const amount = Number(payment.amount_usdc) || 0;
  const multiplier = option.oddsMultiplier ?? option.multiplier ?? 2;
  const { reserveFee, totalCharged, grossReward, netReward } = computeReward(amount, multiplier);
  const { error } = await db.from("prediction_history").insert({
    id: crypto.randomUUID(),
    market_id: payment.market_id, market_title: payment.title ?? "", category_label: payment.category_label ?? "",
    selection_id: payment.selection_id, selection_label: payment.selection_label ?? payment.subtitle ?? "",
    amount, reserve_fee: reserveFee, total_charged: totalCharged, claim_fee_rate: FEE_RATE, payout_multiple: multiplier,
    gross_reward: grossReward, net_reward: netReward,
    wallet_address: payment.user_wallet, payment_reference: payment.payment_reference, payment_request_id: payment.payment_request_id,
    token: payment.token ?? "usdc", reported_at: payment.created_at ?? now, admin_decision_status: "approved",
    // Mise payée avant le résultat mais validée après : elle gagne ou perd comme les autres
    ...(market.is_resolved && market.resolution_outcome_id ? { resolution_outcome_id: market.resolution_outcome_id, resolved_at: market.resolved_at ?? now } : {}),
  });
  if (error) return undo(500, error.message);
  return { ok: true, created: "prediction" };
}

async function pool(db: Db, payment: Payment, undo: Undo): Promise<ApproveResult> {
  const { data: market } = await db.from("mutuel_markets").select("id, status, options").eq("id", payment.market_id).maybeSingle();
  if (!market) return undo(404, "Market not found");
  const options = (typeof market.options === "string" ? JSON.parse(market.options) : market.options) ?? [];
  if (!options.some((o: { id: string }) => o.id === payment.selection_id)) return undo(400, "Invalid option");

  const token = String(payment.token ?? "usdc");
  const amount = Number(payment.amount_usdc);
  const { data: existing } = await db.from("mutuel_bets").select("id").eq("tx_signature", payment.tx_signature).limit(1);
  if (existing?.length) return { ok: true, created: null };
  const base = { market_id: payment.market_id, wallet_address: payment.user_wallet, option_id: payment.selection_id, amount, token, tx_signature: payment.tx_signature ?? null };

  // Le pool est déjà réglé : la mise ne peut plus y entrer, elle est rendue dans le solde
  if (["resolved", "cancelled"].includes(market.status)) {
    const { error } = await db.from("mutuel_bets").insert({ ...base, status: "rejected", payout_amount: amount });
    return error ? undo(500, error.message) : { ok: true, created: "pool", refunded: true };
  }
  // « closed » : les mises payées avant la fermeture entrent encore, tant que le résultat n'est pas donné
  if (!["active", "closed"].includes(market.status)) return undo(400, "Market is not active");

  const { data: other } = await db.from("mutuel_bets").select("id").eq("market_id", payment.market_id).eq("status", "approved").neq("token", token).limit(1);
  if (other?.length) return undo(409, "This market already has bets in another token");

  const { error } = await db.from("mutuel_bets").insert({ ...base, status: "approved" });
  if (error) return undo(500, error.message);
  const { error: rpcErr } = await db.rpc("increment_pool_total", { p_market_id: payment.market_id, p_token: token.toLowerCase(), p_amount: amount });
  if (rpcErr) console.error("[approve-payment] increment_pool_total:", rpcErr.message); // total affiché seulement : les gains partent des mises
  return { ok: true, created: "pool" };
}
