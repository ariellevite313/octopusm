/**
 * Section « Stocks » du Terminal : actions et ETF tokenisés sur Solana, uniquement chez des émetteurs reconnus
 * (xStocks de Backed/Kraken, Ondo Global Markets, Backpack Securities). Source : Jupiter, qui marque ces tokens
 * (étiquettes « xstocks », « ondo », « backpack » et « verified ») : les copies qui reprennent le nom d'une entreprise
 * ne passent pas. Prix, capitalisation, liquidité et variation 24 h en direct, cache 60 s.
 */
import type { TerminalToken } from "@/lib/terminal";

export const STOCK_ISSUERS = { xstocks: "xStocks", ondo: "Ondo", backpack: "Backpack" } as const;
type Issuer = keyof typeof STOCK_ISSUERS;
const QUERIES: [string, Issuer][] = [["xStock", "xstocks"], ["Ondo Tokenized", "ondo"], ["Backpack Securities", "backpack"]];
/**
 * La recherche Jupiter ne renvoie que 20 résultats par requête : sans cette liste, beaucoup d'actions manquaient
 * (celles du portefeuille de Warren Buffett, par exemple). On cherche donc aussi chaque entreprise par son nom.
 */
const COMPANIES = [
  // Portefeuille de Berkshire Hathaway (Warren Buffett)
  "Berkshire", "Apple", "Bank of America", "American Express", "Coca-Cola", "Chevron", "Occidental", "Kraft Heinz", "Moody's", "Chubb",
  "DaVita", "Kroger", "Visa", "Mastercard", "Amazon", "VeriSign", "Sirius", "Citigroup", "Capital One", "Ally", "Constellation Brands",
  "Domino's", "Aon", "Nu Holdings", "Liberty", "UnitedHealth", "Lennar", "Nucor", "Charter", "HEICO",
  // Les plus suivies
  "Alphabet", "Microsoft", "Meta", "Netflix", "Nvidia", "Tesla", "Coinbase", "Robinhood", "Circle", "MicroStrategy", "Palantir", "GameStop",
  "JPMorgan", "Goldman", "Morgan Stanley", "Exxon", "Walmart", "McDonald", "Pfizer", "Johnson", "Procter", "Home Depot", "Broadcom", "AMD",
  "Intel", "Oracle", "Salesforce", "Adobe", "Uber", "Disney", "Nike", "Starbucks", "Boeing", "Eli Lilly", "Novo Nordisk", "Shopify",
  "Spotify", "Airbnb", "Alibaba", "Micron", "Taiwan Semiconductor", "ASML", "Costco", "PepsiCo", "AbbVie", "Merck", "S&P 500", "Nasdaq",
  "Dow Jones", "Russell", "Gold", "Silver", "Treasury", "Bitcoin",
];

/** Lance les recherches par petits groupes pour ne pas se faire limiter par Jupiter. */
async function searchAll(qs: string[], n = 6): Promise<Jup[]> {
  const out: Jup[] = [];
  for (let i = 0; i < qs.length; i += n) out.push(...(await Promise.all(qs.slice(i, i + n).map(search))).flat());
  return out;
}

type Jup = {
  id: string; name: string; symbol: string; icon?: string | null; usdPrice?: number | null; mcap?: number | null; fdv?: number | null;
  liquidity?: number | null; isVerified?: boolean | null; tags?: string[] | null; firstPool?: { id?: string; createdAt?: string } | null;
  stats24h?: { priceChange?: number | null; buyVolume?: number | null; sellVolume?: number | null } | null;
};

const cache = new Map<string, { at: number; v: TerminalToken[] }>();

async function search(q: string): Promise<Jup[]> {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 800)); continue; }
      if (!r.ok) return [];
      const j = await r.json();
      return Array.isArray(j) ? (j as Jup[]) : [];
    } catch { return []; }
  }
  return [];
}

const issuerOf = (t: Jup): Issuer | null => {
  const tags = t.tags ?? [];
  return tags.includes("xstocks") ? "xstocks" : tags.includes("ondo") ? "ondo" : tags.includes("backpack") ? "backpack" : null;
};

function toToken(t: Jup, iss: Issuer): TerminalToken {
  const vol = (t.stats24h?.buyVolume ?? 0) + (t.stats24h?.sellVolume ?? 0);
  const pos = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 ? n : null);
  return {
    mint: t.id, symbol: t.symbol.slice(0, 16),
    // Nom de l'entreprise sans la mention de l'émetteur (affichée à part)
    name: t.name.replace(/\s*\(Ondo Tokenized\+?\)|\s+Ondo Tokenized\+?|\s+xStock|\s+-\s+Backpack Securities/gi, "").slice(0, 40),
    logo: t.icon ?? null, price: pos(t.usdPrice), change24h: t.stats24h?.priceChange ?? null, volume24h: vol || null,
    mcap: pos(t.mcap) ?? pos(t.fdv), liquidity: pos(t.liquidity), pool: "", createdAt: t.firstPool?.createdAt ?? null,
    chain: "solana", verified: true, issuer: STOCK_ISSUERS[iss],
  };
}

/**
 * Toutes les actions en une seule demande : la liste des tokens vérifiés de Jupiter (environ 5 Mo), dont on garde les trois émetteurs.
 * Avant, on cherchait entreprise par entreprise ; Jupiter en refusait la plupart et il en manquait beaucoup.
 */
let all: { at: number; v: Jup[] } | null = null;
let allJob: Promise<Jup[]> | null = null;
async function allStocks(): Promise<Jup[]> {
  if (all && Date.now() - all.at < 600_000) return all.v;
  allJob ??= (async () => {
    try {
      const r = await fetch("https://lite-api.jup.ag/tokens/v2/tag?query=verified", { signal: AbortSignal.timeout(25_000), cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      const v = Array.isArray(j) ? (j as Jup[]).filter((t) => t.isVerified && issuerOf(t)) : [];
      if (v.length) all = { at: Date.now(), v };
      return v.length ? v : (all?.v ?? []);
    } catch { return all?.v ?? []; } finally { allJob = null; }
  })();
  return allJob;
}

/** Liste des actions tokenisées (q : recherche d'une entreprise ou d'un ticker) */
export async function stocksList(q = ""): Promise<TerminalToken[]> {
  const key = q.toLowerCase();
  const hit = cache.get(key);
  // La liste complète demande beaucoup de recherches : gardée 10 min ; une recherche précise, 60 s
  if (hit && Date.now() - hit.at < (q ? 60_000 : 600_000)) return hit.v;
  const every = await allStocks();
  if (every.length) {
    const w = q.trim().toLowerCase();
    const v = every.filter((t) => (w ? `${t.symbol} ${t.name} ${t.id}`.toLowerCase().includes(w) : (t.usdPrice ?? 0) > 0)) // sans prix : pas encore échangée, trouvée par la recherche
      .map((t) => toToken(t, issuerOf(t)!)).sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0) || (b.volume24h ?? 0) - (a.volume24h ?? 0));
    if (v.length) return w ? v.slice(0, 120) : v;
  }
  const queries = q ? QUERIES.map(([w]) => `${q} ${w}`).concat([q]) : QUERIES.map(([w]) => w).concat(COMPANIES);
  const found = await searchAll(queries);
  const seen = new Set<string>();
  const out: TerminalToken[] = [];
  for (const t of found) {
    const iss = issuerOf(t);
    if (!iss || !t.isVerified || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(toToken(t, iss));
  }
  // Les plus liquides d'abord (prix plus fiables)
  out.sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
  const v = out.slice(0, q ? 80 : 400);
  if (!v.length && hit) return hit.v;
  if (v.length) { cache.set(key, { at: Date.now(), v }); if (cache.size > 200) cache.delete(cache.keys().next().value as string); }
  return v;
}

/** Logos posés à la main (priorité sur Jupiter / DexScreener) : action reconnue, icône officielle */
const STOCK_LOGO_OVERRIDE: Record<string, string> = { Xs6B6zawENwAbWVi7w92rjazLuAr5Az59qgWKcNb45x: "/stocks/brk-b.png" };
export type PairedStock = { mint: string; name: string; symbol: string; logo: string | null; issuer: string };
const pairCache = new Map<string, { at: number; v: PairedStock | null }>();

/** Secours DexScreener : nom, ticker et logo d'une action tokenisée quand Jupiter ne répond pas. */
async function dexFallback(mint: string): Promise<PairedStock | null> {
  const iss: Issuer | null = mint.startsWith("Xs") ? "xstocks" : /ondo$/i.test(mint) ? "ondo" : null;
  if (!iss) return null;
  try {
    const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { pairs?: { baseToken?: { address?: string; name?: string; symbol?: string }; info?: { imageUrl?: string } }[] };
    const mine = (j.pairs ?? []).filter((p) => p.baseToken?.address === mint);
    const b = mine[0]?.baseToken;
    // Le nom doit porter la mention de l'émetteur : écarte les copies qui reprennent seulement un nom d'entreprise
    if (!b?.name || !(iss === "xstocks" ? /xstock/i.test(b.name) : /ondo/i.test(b.name))) return null;
    const name = b.name.replace(/\s*\(Ondo Tokenized\+?\)|\s+Ondo Tokenized\+?|\s+xStock/gi, "").slice(0, 40);
    return { mint, name, symbol: (b.symbol ?? "").slice(0, 16), logo: STOCK_LOGO_OVERRIDE[mint] ?? mine.find((p) => p.info?.imageUrl)?.info?.imageUrl ?? null, issuer: STOCK_ISSUERS[iss] };
  } catch { return null; }
}

/** L'action réelle derrière ce mint (xStocks, Ondo, Backpack), ou null : sert au « Paired with » d'un token. */
export async function stockByMint(mint: string): Promise<PairedStock | null> {
  const hit = pairCache.get(mint);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.v;
  // Un échec de Jupiter (limite, délai) ne doit pas être gardé comme « pas une action » : on réessaie une fois, sans mettre en cache
  let list = await search(mint);
  if (!list.length) { await new Promise((r) => setTimeout(r, 700)); list = await search(mint); }
  if (!list.length) {
    // Jupiter ne répond pas : secours DexScreener, seulement pour les adresses typiques des émetteurs (xStocks « Xs… », Ondo « …ondo »)
    const v = await dexFallback(mint);
    if (v) pairCache.set(mint, { at: Date.now(), v });
    return v;
  }
  const t = list.find((x) => x.id === mint);
  const iss = t ? issuerOf(t) : null;
  const v = t && iss && t.isVerified ? (({ name, symbol, logo }) => ({ mint, name, symbol, logo: STOCK_LOGO_OVERRIDE[mint] ?? logo, issuer: STOCK_ISSUERS[iss] }))(toToken(t, iss)) : null;
  pairCache.set(mint, { at: Date.now(), v });
  if (pairCache.size > 2000) pairCache.delete(pairCache.keys().next().value as string);
  return v;
}
