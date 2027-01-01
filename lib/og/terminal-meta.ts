import type { Metadata } from "next";
import { TERMINAL_CHAINS } from "@/lib/trade-card";

const SITE = "https://omdot.fun";
const okMint = (m?: string): m is string => !!m && (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m) || /^0x[0-9a-fA-F]{40}$/.test(m));
type Known = { name: string; ticker: string; description: string | null } | null;

/**
 * Aperçu d'un lien /terminal?mint=… : le nom du token et sa carte, pas l'image générale du Terminal.
 * Les liens /launchpad/<mint> des tokens déjà en échange renvoient ici : sans ça, chaque partage montrait la même image.
 * `token` : notre fiche du token s'il a été lancé sur OM (aucun appel externe ici, la page reste rapide).
 */
export function terminalMeta(mint: string | undefined, chain: string | undefined, token: Known): Metadata {
  const c = chain && (TERMINAL_CHAINS as string[]).includes(chain) ? chain : "";
  const has = okMint(mint);
  const title = has ? (token ? `${token.name} ($${token.ticker}) on OMdotfun` : "Token chart and trades on OMdotfun") : "Terminal · OMdotfun";
  const description = has
    ? (token?.description?.trim().slice(0, 200) || (token ? `${token.name} ($${token.ticker}): live chart, holders and trades on OMdotfun.` : "Live chart, holders and trades on OMdotfun."))
    : "Find any Solana token, see its chart and trade it on OMdotfun.";
  const url = has ? `${SITE}/terminal?${c ? `chain=${c}&` : ""}mint=${mint}` : `${SITE}/terminal`;
  const image = has ? `/api/og/token/${mint}?wide=1${c ? `&chain=${c}` : ""}` : "/api/og/terminal";
  const images = [{ url: image, width: 1200, height: 630, alt: title }];
  return {
    title: { absolute: title }, description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: "OMdotfun", type: "website", images },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
