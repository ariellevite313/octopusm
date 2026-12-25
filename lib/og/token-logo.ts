/** Logo d'un token pour les cartes de partage : fichier du site pour les tokens partenaires, sinon son image, sinon Jupiter ou DexScreener. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { AURA_COIN, AURA_MINT } from "@/lib/aura";
import { WARREN_MINT } from "@/lib/warren";
import { remoteImage, toPng } from "@/lib/og/pnl-card";

const LOCAL: Record<string, string> = { [WARREN_MINT]: "/warren.png", ...(AURA_MINT ? { [AURA_MINT]: AURA_COIN } : {}) };

export async function tokenLogo(mint: string, url: string | null, origin: string): Promise<string | null> {
  const file = LOCAL[mint];
  if (file) { const png = await readFile(path.join(process.cwd(), "public", file)).then(toPng).catch(() => null); if (png) return png; }
  const img = await remoteImage(url, origin);
  if (img || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return img;
  // Image d'origine injoignable (IPFS lent, lien mort) : celle des annuaires de tokens
  const { jupTokens } = await import("@/lib/bags");
  const other = (await jupTokens([mint]).catch(() => null))?.get(mint)?.icon ?? null;
  return other && other !== url ? remoteImage(other, origin) : null;
}
