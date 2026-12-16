/**
 * Solde retirable d'un wallet (gains de prédictions, commissions de parrainage, Up/Down, pools) moins les retraits
 * déjà payés ou en cours. Utilisé par la demande de retrait et par le paiement automatique des ambassadeurs.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function availableWithdrawBalance(admin: any, wallet: string, token: "usdc" | "clawdtrust"): Promise<number> {
  // ── Calculer la balance réelle disponible côté serveur ────────────────────
  const isUsdc = token === "usdc";
  const isClt  = (t: string) => t === "clawdtrust" || t === "clt";

  const [predRes, commRes, updownRes, mutuelRes, withdrawnRes] = await Promise.all([
    // Prediction history wins
    admin
      .from("prediction_history_with_status")
      .select("token, net_reward, result_status")
      .eq("wallet_address", wallet),

    // Referral commissions
    admin
      .from("referral_commissions")
      .select("amount_usdc, amount_clt")
      .eq("referrer_wallet", wallet),

    // Up/Down wins
    admin
      .from("updown_bets")
      .select("token, payout")
      .eq("wallet_address", wallet)
      .in("status", ["won", "claimed", "paid"]),

    // Mutuel pool wins
    admin
      .from("mutuel_bets")
      .select("token, payout_amount")
      .eq("wallet_address", wallet)
      .not("payout_amount", "is", null),

    // Deduct all non-rejected withdrawals (paid + in-flight)
    admin
      .from("withdrawal_requests")
      .select("token, amount")
      .eq("wallet_address", wallet)
      .in("status", ["paid", "pending", "approved"]),
  ]);

  const isWin = (s: string) => ["win", "claimed", "paid"].includes(s);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const predGains = (predRes.data ?? []).filter((b: any) =>
    isWin(b.result_status) && (isUsdc ? b.token === "usdc" : isClt(b.token))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ).reduce((s: number, b: any) => s + (b.net_reward ?? 0), 0);

  const commGains = isUsdc
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? (commRes.data ?? []).reduce((s: number, r: any) => s + (r.amount_usdc ?? 0), 0)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    : (commRes.data ?? []).reduce((s: number, r: any) => s + (r.amount_clt ?? 0), 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updownGains = (updownRes.data ?? []).filter((b: any) =>
    isUsdc ? b.token === "usdc" || !b.token : isClt(b.token ?? "")
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ).reduce((s: number, b: any) => s + (b.payout ?? 0), 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mutuelGains = (mutuelRes.data ?? []).filter((b: any) =>
    isUsdc ? b.token === "usdc" || !b.token : isClt(b.token ?? "")
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  // 5 % de frais de retrait sur les gains de pools (affichés nets dans /api/pools/winnings)
  ).reduce((s: number, b: any) => s + Math.floor(Number(b.payout_amount ?? 0) * 0.95 * 1_000_000) / 1_000_000, 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withdrawn = (withdrawnRes.data ?? []).filter((w: any) =>
    isUsdc ? w.token === "usdc" : w.token === "clawdtrust"
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ).reduce((s: number, w: any) => s + (w.amount ?? 0), 0);

  const availableBalance = Math.max(0, predGains + commGains + updownGains + mutuelGains - withdrawn);

  return availableBalance;
}
