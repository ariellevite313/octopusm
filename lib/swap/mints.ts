/** Adresses et réglages de swap, sans @solana/web3.js : utilisable partout dans le navigateur sans alourdir les pages. */
export const SWAP_FEE_BPS = 30;
export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** WARREN, token d'OM, aussi utilisable pour payer */
export const WARREN_BASE_MINT = "F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4";
export const SLIPPAGE_MIN_BPS = 10;
export const SLIPPAGE_MAX_BPS = 2000; // 20 %
export const SWAP_FEE_WALLET = process.env.NEXT_PUBLIC_TREASURY_ADDRESS ?? "EsR6usyjCzhgL6dZFqHRsw6pDh7CgvfHtkQzCybJMuCZ";

/** Mint dans lequel on prend les frais : SOL en priorité, sinon USDC, sinon USDT ; null si la paire n'a ni l'un ni l'autre. */
export function feeMintFor(inputMint: string, outputMint: string): string | null {
  if (inputMint === SOL_MINT || outputMint === SOL_MINT) return SOL_MINT;
  if (inputMint === USDC_MINT || outputMint === USDC_MINT) return USDC_MINT;
  if (inputMint === USDT_MINT || outputMint === USDT_MINT) return USDT_MINT;
  if (inputMint === WARREN_BASE_MINT || outputMint === WARREN_BASE_MINT) return WARREN_BASE_MINT;
  return null;
}

/** Le token échangé : le côté le moins « monnaie » (SOL, puis USDC, USDT, WARREN ; tout autre token passe avant). */
export function tradedMint(inputMint: string, outputMint: string): string {
  const rank = (m: string) => [SOL_MINT, USDC_MINT, USDT_MINT, WARREN_BASE_MINT].indexOf(m);
  const ri = rank(inputMint), ro = rank(outputMint);
  const r = (x: number) => (x < 0 ? 99 : x);
  return r(ro) > r(ri) ? outputMint : inputMint;
}
