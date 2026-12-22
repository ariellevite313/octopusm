/** Mémorise un achat ou une vente d'un token OM (base des votes) et met tout de suite à jour les votes du projet. */
import { fetchTokenUsd } from "@/lib/launch/onchain-price";
import { refreshToken } from "./refresh";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type RecordedTrade = { txId: string; tokenId: string; wallet: string; side: "buy" | "sell"; usd: number; tokenAmount: number; tsMs: number };

/**
 * Montant retenu pour un achat. Le montant payé est lu sur le solde du wallet : un virement glissé dans la même
 * transaction le gonflerait. On ne retient donc jamais plus que la valeur des tokens reçus au prix du marché (+30 %).
 */
export function boundedUsd(paidUsd: number, tokenAmount: number, marketPrice: number | null): number {
  if (!marketPrice || !(marketPrice > 0)) return paidUsd;
  return Math.min(paidUsd, tokenAmount * marketPrice * 1.3);
}

/** Prix du marché, pour les swaps hors courbe (sur la courbe, le montant vient du coffre du pool). */
export const marketPriceOf = (mint: string) => fetchTokenUsd(mint).catch(() => null);

export async function recordTrade(db: Db, t: RecordedTrade): Promise<string | null> {
  if (!(t.usd > 0) || !(t.tokenAmount > 0)) return "empty trade";
  const { error } = await db.from("token_trades").upsert({
    tx_id: t.txId, token_id: t.tokenId, wallet: t.wallet, side: t.side, usd: t.usd, token_amount: t.tokenAmount,
    ts: new Date(t.tsMs).toISOString(),
  }, { onConflict: "tx_id,token_id", ignoreDuplicates: true });
  if (error) return error.message as string;
  await refreshToken(db, t.tokenId).catch((e) => console.error("[hackathon] refresh", e));
  return null;
}
