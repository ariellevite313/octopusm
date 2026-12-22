/** Règles de règlement d'un round Up/Down. Sans réseau ni base : testé par tests/updown-settle.test.ts. */
export type Bet = { id: string; wallet_address: string; direction: "up" | "down"; amount: number | string; status: string };
export type BetUpdate = { id: string; status: "won" | "lost" | "refunded"; payout: number };
export type Settlement = { market: "resolved" | "cancelled"; outcome: "up" | "down" | null; updates: BetUpdate[] };

export const outcomeOf = (close: number, strike: number): "up" | "down" | null => (close > strike ? "up" : close < strike ? "down" : null);
const floor6 = (n: number) => Math.floor(n * 1_000_000 + 1e-6) / 1_000_000;

/** Tout le monde récupère sa mise, y compris les mises payées mais pas encore validées. */
export function refundAll(bets: Bet[]): BetUpdate[] {
  return bets.filter((b) => b.status === "approved" || b.status === "pending").map((b) => ({ id: b.id, status: "refunded", payout: Number(b.amount) }));
}

/**
 * Le pool est recalculé à partir des mises, jamais du total affiché : on ne verse donc jamais plus que ce qui a été misé.
 * Rejouable : les mises déjà réglées comptent dans le pool mais ne sont pas modifiées une seconde fois.
 */
export function settle(bets: Bet[], close: number, strike: number, feePct: number): Settlement {
  const outcome = outcomeOf(close, strike);
  if (!outcome) return { market: "cancelled", outcome: null, updates: refundAll(bets) };
  const inPool = bets.filter((b) => ["approved", "won", "lost", "claimed", "paid"].includes(b.status));
  const sum = (l: Bet[]) => l.reduce((n, b) => n + Number(b.amount), 0);
  const winners = inPool.filter((b) => b.direction === outcome), total = sum(inPool), win = sum(winners);
  // Personne en face : pas de perdants pour payer les gains, tout est rendu
  if (total > 0 && win === total) return { market: "cancelled", outcome: null, updates: refundAll(bets) };
  const net = total * (1 - feePct / 100);
  return {
    market: "resolved", outcome,
    updates: inPool.filter((b) => b.status === "approved").map((b) => b.direction === outcome
      ? { id: b.id, status: "won", payout: floor6((Number(b.amount) / win) * net) }
      : { id: b.id, status: "lost", payout: 0 }),
  };
}
