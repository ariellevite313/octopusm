/**
 * Swap pour une app partenaire : frais OM habituels (0,3 %, 0,03 % sur les grands tokens), dont 40 % pour le partenaire,
 * versés à son wallet dans la même transaction (comme « Chill ton sac »). Sur les tokens lancés sur OM, les 0,3 %
 * s'appliquent aussi quand le swap vient d'un partenaire.
 */
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { SOL_MINT, USDC_MINT, ataOf, feeMintFor } from "@/lib/swap/core";
import { CHILL_SHARE_BPS, RENT_EXEMPT_MIN } from "@/lib/swap/chill";
import type { SwapRef } from "@/lib/swap/jupiter";

/** 40 % des 0,3 % = 12 points de base */
export const PARTNER_SHARE_BPS = CHILL_SHARE_BPS;

/** Part du partenaire pour ce swap, ou null si son wallet ne peut pas la recevoir (pas de SOL, ou pas de compte USDC). */
export async function partnerRef(payout: string, inputMint: string, outputMint: string): Promise<SwapRef> {
  const feeMint = feeMintFor(inputMint, outputMint);
  const conn = solanaConnection();
  const to = new PublicKey(payout);
  if (feeMint === SOL_MINT) { if ((await conn.getBalance(to).catch(() => 0)) < RENT_EXEMPT_MIN) return null; }
  else if (feeMint === USDC_MINT) { if (!(await conn.getAccountInfo(ataOf(to, new PublicKey(USDC_MINT))).catch(() => null))) return null; }
  else return null;
  return { wallet: payout, shareBps: PARTNER_SHARE_BPS };
}
