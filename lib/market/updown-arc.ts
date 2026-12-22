/**
 * Up/Down sur Arc (wallet EVM / MetaMask).
 * Même principe que Solana : la mise part en USDC (natif Arc) vers l'adresse des paris avec un mémo,
 * puis le pari est enregistré via /api/updown/bet (vérifié côté serveur, validé par l'admin).
 */
import { REFUNDED_MSG, recordPaid } from "@/lib/market/record-paid";
import { sendArcUsdc } from "@/lib/arc-payments";

export async function submitUpDownArc(p: {
  marketId: string;
  direction: "up" | "down";
  amount: number;
  walletAddress: string;
}): Promise<{ success: true; hash: string } | { success: false; error: string }> {
  const memo = `updown?market=${p.marketId}&dir=${p.direction}&wallet=${p.walletAddress}`;
  const sent = await sendArcUsdc({ from: p.walletAddress, amount: p.amount, memo });
  if (!sent.success) return { success: false, error: sent.error };

  const rec = await recordPaid("/api/updown/bet", { market_id: p.marketId, wallet_address: p.walletAddress, direction: p.direction, amount: p.amount, tx_signature: sent.hash, chain: "arc" });
  if (!rec.ok) return { success: false, error: rec.error };
  if (rec.refunded) return { success: false, error: REFUNDED_MSG };
  return { success: true, hash: sent.hash };
}
