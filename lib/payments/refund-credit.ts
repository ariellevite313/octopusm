/** Paiement reçu mais mise impossible (marché fermé) : le montant est rendu dans le solde retirable. Une seule fois par transaction. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function creditRefund(db: any, p: { tx: string; wallet: string; token: string; amount: number; reason: string }): Promise<boolean> {
  const { error } = await db.from("balance_refunds").insert({ tx_id: p.tx, wallet_address: p.wallet, token: p.token, amount: p.amount, reason: p.reason });
  if (!error || error.code === "23505") return true;
  console.error("[refund-credit]", error.message);
  return false;
}
