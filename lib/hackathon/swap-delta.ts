/**
 * Lit, dans une transaction Solana, ce que le signataire a vraiment acheté ou vendu d'un token.
 * Sert aux swaps faits après la graduation (Jupiter) : rien n'est cru du client.
 *  - tokens : variation du solde du token pour ce wallet ;
 *  - SOL net : variation du SOL natif + du SOL enveloppé (WSOL) du wallet, frais du réseau retirés.
 */
export type TokenBal = { mint: string; owner?: string; uiTokenAmount: { uiAmountString?: string | null; amount: string } };

const WSOL = "So11111111111111111111111111111111111111112";

const STABLES = ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]; // USDC, USDT

/** Payé (ou reçu) en SOL, ou en dollars (USDC / USDT) : l'un des deux seulement. */
export type SwapDelta = { side: "buy" | "sell"; tokenAmount: number; solAmount: number; stableUsd?: number };

export function swapDelta(p: {
  wallet: string; mint: string; feeLamports: number;
  preLamports: number; postLamports: number;
  preTokens: TokenBal[]; postTokens: TokenBal[];
}): SwapDelta | null {
  const sum = (list: TokenBal[], mint: string) =>
    list.filter((b) => b.mint === mint && b.owner === p.wallet).reduce((n, b) => n + Number(b.uiTokenAmount.uiAmountString ?? 0), 0);
  const tokenDelta = sum(p.postTokens, p.mint) - sum(p.preTokens, p.mint);
  const solDelta = (p.postLamports - p.preLamports) / 1e9 + (sum(p.postTokens, WSOL) - sum(p.preTokens, WSOL)) + p.feeLamports / 1e9;
  if (!(tokenDelta !== 0)) return null;
  // Achat ou vente en USDC / USDT : le SOL qui bouge n'est alors que le loyer d'un compte
  const stable = STABLES.reduce((n, m) => n + sum(p.postTokens, m) - sum(p.preTokens, m), 0);
  if (tokenDelta > 0 && stable < 0) return { side: "buy", tokenAmount: tokenDelta, solAmount: 0, stableUsd: -stable };
  if (tokenDelta < 0 && stable > 0) return { side: "sell", tokenAmount: -tokenDelta, solAmount: 0, stableUsd: stable };
  if (tokenDelta > 0 && solDelta < 0) return { side: "buy", tokenAmount: tokenDelta, solAmount: -solDelta };
  if (tokenDelta < 0 && solDelta > 0) return { side: "sell", tokenAmount: -tokenDelta, solAmount: solDelta };
  return null;
}
