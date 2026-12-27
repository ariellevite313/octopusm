/**
 * Terminal OM : listes de tokens Solana (tendance, nouveaux, recherche) depuis GeckoTerminal.
 * SOL et les stablecoins ne sont pas listés comme token à échanger.
 */
import { CLT_LOGO, CLT_MINT } from "@/lib/clt";
import { DOGE_MINT } from "@/lib/solana/doge";
import { SOL_MINT, USDC_MINT } from "@/lib/swap/mints";
import { isRemovedToken } from "@/lib/removed-tokens";

export type TerminalToken = {
  mint: string; symbol: string; name: string; logo: string | null;
  price: number | null; change24h: number | null; change1h?: number | null; volume24h: number | null; mcap: number | null; liquidity: number | null;
  /** Valeur entièrement diluée (FDV) : avec le prix, donne le max supply */
  fdv?: number | null;
  /** Pour le tableau plein écran (GeckoTerminal) : variation 5 min, volume et transactions de la dernière heure */
  change5m?: number | null; volume1h?: number | null; txns1h?: { buys: number; sells: number } | null;
  /** Tableau large (comme DexScreener) : variation 6 h, puis volume et transactions par période (5m, 1h, 6h, 24h) avec acheteurs et vendeurs */
  change6h?: number | null;
  /** Plateforme du pool (GeckoTerminal : pump-fun, pumpswap, raydium, meteora…) et monnaie de la paire (adresse) : pour les filtres */
  dexId?: string | null; quote?: string | null;
  /** Suivi des wallets d'OM (24 h) : KOLs et smart money qui ont tradé, acheteurs, part des 10 plus gros holders (%) */
  track?: { kols: number; smart: number; buyers: number; top10: number | null;
    /** dev (créateur) : part qu'il détient encore (%), tokens lancés et migrés */
    dev?: string | null; devHold?: number | null; devLaunched?: number | null; devMigrated?: number | null };
  frames?: Partial<Record<"m5" | "h1" | "h6" | "h24", { vol: number | null; buys: number; sells: number; makers: number | null }>>;
  pool: string; createdAt: string | null;
  /** chaîne du token (solana par défaut) ; href : page OM à ouvrir à la place du Terminal (tokens Arc) */
  chain?: TerminalChain; href?: string | null;
  /** Petit logo posé sur l'icône à la place de celui du réseau : monnaie de paire (DSOL-20 : Dogecoin, PSOL-20 : Pepe, CLT-20 : ClawdTrust) */
  badge?: string | null;
  /** Émetteur d'une action tokenisée (xStocks, Ondo, Backpack) : affiché sous le nom */
  issuer?: string | null;
  /** vérifié par Jupiter (Solana) ou lancé sur OM : pastille bleue */
  verified?: boolean;
  /** Token annoncé mais pas encore lancé (Omero) : ligne affichée « Bientôt », sans ouverture */
  soon?: boolean;
  /** Infos DexScreener : profil payé (Enhanced Token Info) ou boosté, site web, réseaux sociaux */
  dex?: DexInfo;
};

export type DexInfo = { paid: boolean; boost: number; website: string | null; socials: { type: string; url: string }[] };

export type TerminalChain = "solana" | "arc" | "base" | "bnb" | "hyperliquid" | "ethereum" | "arbitrum" | "polygon" | "avalanche" | "ink" | "elysium" | "robinhood";
/** Réseau GeckoTerminal de chaque chaîne (null : pas encore disponible) */
export const GT_NET: Record<TerminalChain, string | null> = { solana: "solana", base: "base", bnb: "bsc", hyperliquid: "hyperevm", ethereum: "eth", arbitrum: "arbitrum", polygon: "polygon_pos", avalanche: "avax", ink: "ink", arc: null, elysium: "elysium", robinhood: "robinhood" };
/** Explorateurs des reseaux suivis dans le Terminal mais pas encore tradables (0x ne les gere pas) */
export const EXTRA_EXPLORERS: Partial<Record<TerminalChain, string>> = { robinhood: "https://robinhoodchain.blockscout.com" };
/** Logos choisis par OM pour certains tokens (prioritaires sur ceux des sources) */
export const LOGO_OVERRIDES: Record<string, string> = {
  ...(CLT_MINT ? { [CLT_MINT]: CLT_LOGO } : {}), // $CLT, ClawdTrust : par adresse, jamais par nom
  ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe: "/tokens/ant.png", // ANT, Anthropic (Backpack Securities)
};
/** Logo cherché par le serveur (contrat du token, GeckoTerminal…) quand la liste n'en a pas donné */
export const findLogo = (chain: string | null | undefined, mint: string): string | null => (/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(mint) ? `/api/token-logo?chain=${chain ?? "solana"}&a=${mint}` : null);
export const logoFor = (mint: string, logo: string | null | undefined): string | null => LOGO_OVERRIDES[mint] ?? logo ?? null;

export const CHAINS: { id: TerminalChain; name: string; logo: string; ready: boolean }[] = [
  { id: "solana", name: "Solana", logo: "/chains/solana.png", ready: true },
  { id: "arc", name: "Arc", logo: "/chains/arc.png", ready: true },
  { id: "base", name: "Base", logo: "/chains/base.png", ready: true },
  { id: "bnb", name: "BNB", logo: "/chains/bnb.png", ready: true },
  { id: "hyperliquid", name: "Hyperliquid", logo: "/chains/hyperliquid.png", ready: true },
  { id: "ethereum", name: "Ethereum", logo: "/chains/ethereum.png", ready: true },
  { id: "arbitrum", name: "Arbitrum", logo: "/chains/arbitrum.png", ready: true },
  { id: "polygon", name: "Polygon", logo: "/chains/polygon.png", ready: true },
  { id: "avalanche", name: "Avalanche", logo: "/chains/avalanche.png", ready: true },
  { id: "ink", name: "Ink", logo: "/chains/ink.png", ready: true },
  { id: "elysium", name: "Elysium", logo: "/chains/elysium.png", ready: true },
  { id: "robinhood", name: "Robinhood", logo: "/chains/robinhood.png", ready: true },
];

const GT = "https://api.geckoterminal.com/api/v2";
const SKIP = new Set([SOL_MINT, USDC_MINT, "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  // Base / BNB : ETH, USDC, USDT, WBNB, BUSD… ne sont pas listés comme tokens à échanger
  "0x4200000000000000000000000000000000000006", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2",
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", "0x55d398326f99059ff775485246999027b3197955", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", "0xe9e7cea3dcae0e3d40d4f4c7ac10f4b75d0d20e1",
]);

/** Adresses jamais listées comme token à échanger (SOL, USDC, USDT, natifs enveloppés...) */
export const isSkipped = (a: string) => SKIP.has(a) || SKIP.has(a.toLowerCase()) || isRemovedToken(a);

export type GtPool = {
  attributes: {
    address: string; base_token_price_usd?: string | null; fdv_usd?: string | null; market_cap_usd?: string | null;
    reserve_in_usd?: string | null; pool_created_at?: string | null;
    price_change_percentage?: { m5?: string | null; h1?: string | null; h6?: string | null; h24?: string | null }; volume_usd?: { m5?: string | null; h1?: string | null; h6?: string | null; h24?: string | null };
    transactions?: Partial<Record<"m5" | "h1" | "h6" | "h24", { buys?: number; sells?: number; buyers?: number; sellers?: number }>>;
  };
  relationships?: { base_token?: { data?: { id?: string } }; quote_token?: { data?: { id?: string } }; dex?: { data?: { id?: string } } };
};
type GtToken = { id: string; attributes: { address: string; name: string; symbol: string; image_url?: string | null } };

const num = (v: string | null | undefined) => { const n = Number(v); return v != null && Number.isFinite(n) ? n : null; };
/** Capitalisation : 0 veut dire « inconnue » chez GeckoTerminal (offre totale absente) */
const cap = (v: string | null | undefined) => { const n = num(v); return n != null && n > 0 ? n : null; };

export function mapPools(json: { data?: GtPool[]; included?: GtToken[] }, chain: TerminalChain = "solana"): TerminalToken[] {
  const toks = new Map((json.included ?? []).map((t) => [t.id, t.attributes]));
  const seen = new Set<string>();
  const out: TerminalToken[] = [];
  for (const p of json.data ?? []) {
    const base = toks.get(p.relationships?.base_token?.data?.id ?? "");
    if (!base || SKIP.has(base.address) || SKIP.has(base.address.toLowerCase()) || seen.has(base.address)) continue;
    seen.add(base.address);
    const a = p.attributes;
    const img = base.image_url && /^https:\/\//.test(base.image_url) && !/missing/.test(base.image_url) ? base.image_url : null;
    out.push({
      mint: base.address, symbol: base.symbol.slice(0, 16), name: base.name.slice(0, 40), logo: img,
      price: num(a.base_token_price_usd), change24h: num(a.price_change_percentage?.h24), change1h: num(a.price_change_percentage?.h1), volume24h: num(a.volume_usd?.h24),
      mcap: cap(a.market_cap_usd) ?? cap(a.fdv_usd), fdv: cap(a.fdv_usd), liquidity: num(a.reserve_in_usd), pool: a.address, createdAt: a.pool_created_at ?? null, chain,
      change5m: num(a.price_change_percentage?.m5), volume1h: num(a.volume_usd?.h1),
      txns1h: a.transactions?.h1 ? { buys: Number(a.transactions.h1.buys ?? 0), sells: Number(a.transactions.h1.sells ?? 0) } : null,
      change6h: num(a.price_change_percentage?.h6),
      dexId: p.relationships?.dex?.data?.id ?? null,
      quote: (p.relationships?.quote_token?.data?.id ?? "").split("_").slice(1).join("_") || null,
      frames: Object.fromEntries((["m5", "h1", "h6", "h24"] as const).filter((k) => a.transactions?.[k]).map((k) => {
        const x = a.transactions![k]!;
        const mk = x.buyers != null || x.sellers != null ? Number(x.buyers ?? 0) + Number(x.sellers ?? 0) : null;
        return [k, { vol: num(a.volume_usd?.[k]), buys: Number(x.buys ?? 0), sells: Number(x.sells ?? 0), makers: mk }];
      })),
    });
  }
  return out;
}

const cache = new Map<string, { at: number; v: TerminalToken[] }>();

export type ListKind = "trending" | "new" | "volume" | "crypto" | "search";
/** Onglet Crypto : seuil de capitalisation */
export const CRYPTO_MIN_MCAP = 50_000_000;
/** Réseaux tradables chez nous (Elysium et Robinhood : pas encore de swap) */
export const TRADABLE: TerminalChain[] = ["solana", "arc", "base", "bnb", "hyperliquid", "ethereum", "arbitrum", "polygon", "avalanche", "ink"];
const STABLE = /^(usd|dai$|fdusd|pyusd|usde|susde|eurc|tusd|busd|frax|lusd|gho)/i;
const SOL_USDC_POOL = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2";

export async function gtJson(url: string) {
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!r.ok) throw new Error(`gecko ${r.status}`);
  return r.json();
}

/** SOL (pool SOL/USDC) pour la tête des listes Solana */
export async function solToken(): Promise<TerminalToken | null> {
  const sol = await gtJson(`${GT}/networks/solana/pools/${SOL_USDC_POOL}`).catch(() => null) as { data?: GtPool } | null;
  const a = sol?.data?.attributes;
  if (!a) return null;
  return { mint: SOL_MINT, symbol: "SOL", name: "Solana", logo: "/chains/solana.png", price: num(a.base_token_price_usd), change24h: num(a.price_change_percentage?.h24), change1h: num(a.price_change_percentage?.h1), volume24h: num(a.volume_usd?.h24), mcap: cap(a.market_cap_usd) ?? cap(a.fdv_usd), liquidity: num(a.reserve_in_usd), pool: SOL_USDC_POOL, createdAt: null, chain: "solana", verified: true };
}

/** Omero : le token d'OM, annoncé avant son lancement */
export const OMERO_SOON: TerminalToken = { mint: "omero-soon", symbol: "OMERO", name: "Omero", logo: "/octo-coin.png", price: null, change24h: null, volume24h: null, mcap: null, liquidity: null, pool: "", createdAt: null, chain: "solana", verified: true, soon: true };

/** Gros tokens d'un réseau : pools au plus gros volume (2 pages), capitalisation >= 50 M$. SOL en tête sur Solana. */
async function cryptoList(chain: TerminalChain, net: string): Promise<TerminalToken[]> {
  const pages = await Promise.all([
    gtJson(`${GT}/networks/${net}/pools?include=base_token&sort=h24_volume_usd_desc&page=1`),
    gtJson(`${GT}/networks/${net}/pools?include=base_token&sort=h24_volume_usd_desc&page=2`).catch(() => ({})),
  ]);
  const seen = new Set<string>();
  const out: TerminalToken[] = [];
  if (chain === "solana") {
    const sol = await gtJson(`${GT}/networks/solana/pools/${SOL_USDC_POOL}`).catch(() => null) as { data?: GtPool } | null;
    const a = sol?.data?.attributes;
    if (a) out.push({ mint: SOL_MINT, symbol: "SOL", name: "Solana", logo: "/chains/solana.png", price: num(a.base_token_price_usd), change24h: num(a.price_change_percentage?.h24), volume24h: num(a.volume_usd?.h24), mcap: cap(a.market_cap_usd) ?? cap(a.fdv_usd), liquidity: num(a.reserve_in_usd), pool: SOL_USDC_POOL, createdAt: null, chain, verified: true });
    seen.add(SOL_MINT);
  }
  for (const j of pages) for (const t of mapPools(j, chain)) {
    if (seen.has(t.mint) || (t.mcap ?? 0) < CRYPTO_MIN_MCAP || STABLE.test(t.symbol)) continue;
    seen.add(t.mint); out.push(t);
  }
  return out.sort((x, y) => (y.mcap ?? 0) - (x.mcap ?? 0));
}

/** GeckoTerminal a refusé (trop de demandes) : on le laisse tranquille 45 s, puis on réessaie. */
let gtPausedUntil = 0;
const STALE_MS = 6 * 3_600_000;

export async function terminalList(kind: ListKind, q = "", chain: TerminalChain = "solana"): Promise<TerminalToken[]> {
  const net = GT_NET[chain];
  if (!net) return [];
  const key = `${chain}:${kind}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (kind === "crypto" ? 600_000 : chain === "solana" ? 60_000 : 180_000)) return hit.v; // Crypto : 10 min (limite de GeckoTerminal)
  if (kind === "crypto") {
    if (!TRADABLE.includes(chain)) return [];
    const v = await cryptoList(chain, net);
    cache.set(key, { at: Date.now(), v });
    return v;
  }
  const url = kind === "trending" ? `${GT}/networks/${net}/trending_pools?include=base_token&duration=24h`
    : kind === "new" ? `${GT}/networks/${net}/new_pools?include=base_token`
    : kind === "volume" ? `${GT}/networks/${net}/pools?include=base_token&sort=h24_volume_usd_desc`
    : `${GT}/search/pools?network=${net}&include=base_token&query=${encodeURIComponent(q)}`;
  // Source en pause ou en panne : la dernière bonne liste reste affichée au lieu d'une liste vide
  const stale = hit && Date.now() - hit.at < STALE_MS ? hit.v : null;
  if (Date.now() < gtPausedUntil) { if (stale) return stale; throw new Error("gecko paused"); }
  let v: TerminalToken[];
  try {
    const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (r.status === 429) gtPausedUntil = Date.now() + 45_000;
    if (!r.ok) throw new Error(`gecko ${r.status}`);
    v = mapPools(await r.json(), chain);
  } catch (e) { if (stale) return stale; throw e; }
  if (kind === "new") v = v.filter((t) => (t.liquidity ?? 0) >= 5000);
  cache.set(key, { at: Date.now(), v });
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return v;
}

/** Recherche sur tous les réseaux en un seul appel GeckoTerminal (un appel par réseau dépassait leur limite). */
export async function searchAll(q: string, chains: TerminalChain[]): Promise<TerminalToken[]> {
  const key = `all:search:${chains.join(",")}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const j = await gtJson(`${GT}/search/pools?include=base_token&query=${encodeURIComponent(q)}`) as { data?: (GtPool & { id?: string; relationships?: { network?: { data?: { id?: string } } } })[]; included?: GtToken[] };
  const byNet = new Map<string, TerminalChain>();
  for (const c of chains) { const n = GT_NET[c]; if (n) byNet.set(n, c); }
  const groups = new Map<TerminalChain, GtPool[]>();
  for (const p of j.data ?? []) {
    const net = p.relationships?.network?.data?.id ?? (p.id ?? "").split("_")[0];
    const chain = byNet.get(net);
    if (!chain) continue;
    groups.set(chain, [...(groups.get(chain) ?? []), p]);
  }
  const v = [...groups.entries()].flatMap(([chain, data]) => mapPools({ data, included: j.included }, chain))
    .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
  cache.set(key, { at: Date.now(), v });
  return v;
}

/** Arc : les tokens lancés sur OM (pas encore suivis par GeckoTerminal). Chaque token ouvre sa page OM. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function arcList(db: any, kind: ListKind, q = ""): Promise<TerminalToken[]> {
  let qy = db.from("launchpad_tokens").select("id, name, ticker, logo_url, mint_address, price_usd, market_cap_usd, created_at")
    .eq("chain", "arc").eq("hidden", false).in("status", ["active", "graduating", "graduated"]).limit(50);
  if (kind === "crypto") qy = qy.gte("market_cap_usd", CRYPTO_MIN_MCAP);
  if (kind === "search" && q) qy = qy.or(`ticker.ilike.%${q.replace(/[^\w$-]/g, "")}%,name.ilike.%${q.replace(/[^\w $-]/g, "")}%`);
  qy = kind === "new" ? qy.order("created_at", { ascending: false }) : qy.order("market_cap_usd", { ascending: false, nullsFirst: false });
  const { data } = await qy;
  return ((data ?? []) as { id: string; name: string; ticker: string; logo_url: string | null; mint_address: string | null; price_usd: number | null; market_cap_usd: number | null; created_at: string }[])
    .filter((t) => t.mint_address)
    .map((t) => ({
      mint: t.mint_address as string, symbol: t.ticker.slice(0, 16), name: t.name.slice(0, 40), logo: t.logo_url,
      price: t.price_usd != null ? Number(t.price_usd) : null, change24h: null, volume24h: null,
      mcap: t.market_cap_usd != null ? Number(t.market_cap_usd) : null, liquidity: null, pool: "", createdAt: t.created_at,
      chain: "arc" as const, href: `/launchpad/${t.id}`,
    }));
}

/** DSOL-20 : tokens lancés sur OM en paire DOGE (Solana). Chaque token ouvre sa page OM. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function dsolList(db: any, q = ""): Promise<TerminalToken[]> {
  let qy = db.from("launchpad_tokens").select("id, name, ticker, logo_url, mint_address, price_usd, market_cap_usd, created_at")
    .eq("chain", "solana").eq("quote_asset", DOGE_MINT).eq("hidden", false).in("status", ["active", "graduating", "graduated"]).limit(60);
  if (q) qy = qy.or(`ticker.ilike.%${q.replace(/[^\w$-]/g, "")}%,name.ilike.%${q.replace(/[^\w $-]/g, "")}%`);
  const { data } = await qy.order("created_at", { ascending: false });
  return ((data ?? []) as { id: string; name: string; ticker: string; logo_url: string | null; mint_address: string | null; price_usd: number | null; market_cap_usd: number | null; created_at: string }[])
    .filter((t) => t.mint_address)
    .map((t) => ({
      mint: t.mint_address as string, symbol: t.ticker.slice(0, 16), name: t.name.slice(0, 40), logo: t.logo_url,
      price: t.price_usd != null ? Number(t.price_usd) : null, change24h: null, volume24h: null,
      mcap: t.market_cap_usd != null ? Number(t.market_cap_usd) : null, liquidity: null, pool: "", createdAt: t.created_at,
      chain: "solana" as const, href: `/launchpad/${t.id}`, verified: true, badge: "/chains/dogecoin.png",
    }));
}

/** PSOL-20 (paire PEPE) et CLT-20 (paire ClawdTrust) : même liste que DSOL-20, pour leur monnaie de paire. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pairList(db: any, quoteMint: string, q = "", badge: string | null = null): Promise<TerminalToken[]> {
  let qy = db.from("launchpad_tokens").select("id, name, ticker, logo_url, mint_address, price_usd, market_cap_usd, created_at")
    .eq("chain", "solana").eq("quote_asset", quoteMint).eq("hidden", false).in("status", ["active", "graduating", "graduated"]).limit(60);
  if (q) qy = qy.or(`ticker.ilike.%${q.replace(/[^\w$-]/g, "")}%,name.ilike.%${q.replace(/[^\w $-]/g, "")}%`);
  const { data } = await qy.order("created_at", { ascending: false });
  return ((data ?? []) as { id: string; name: string; ticker: string; logo_url: string | null; mint_address: string | null; price_usd: number | null; market_cap_usd: number | null; created_at: string }[])
    .filter((t) => t.mint_address)
    .map((t) => ({
      mint: t.mint_address as string, symbol: t.ticker.slice(0, 16), name: t.name.slice(0, 40), logo: t.logo_url,
      price: t.price_usd != null ? Number(t.price_usd) : null, change24h: null, volume24h: null,
      mcap: t.market_cap_usd != null ? Number(t.market_cap_usd) : null, liquidity: null, pool: "", createdAt: t.created_at,
      chain: "solana" as const, href: `/launchpad/${t.id}`, verified: true, badge,
    }));
}

/** Retire les doublons entre listes (même token vu par plusieurs sources) en gardant la première fiche et en la complétant. */
function dedupe(all: TerminalToken[][]): TerminalToken[][] {
  const seen = new Map<string, TerminalToken>();
  return all.map((l) => l.filter((t) => {
    const k = `${t.chain ?? "solana"}:${t.mint.startsWith("0x") ? t.mint.toLowerCase() : t.mint}`;
    const first = seen.get(k);
    if (!first) { seen.set(k, t); return true; }
    first.dex = first.dex ?? t.dex;
    first.logo = first.logo ?? t.logo; first.mcap = first.mcap ?? t.mcap; first.liquidity = first.liquidity ?? t.liquidity;
    first.volume24h = first.volume24h ?? t.volume24h; first.price = first.price ?? t.price; first.pool = first.pool || t.pool;
    return false;
  }));
}

/** Fusionne les listes de plusieurs réseaux : récents d'abord pour « new », plus gros volume pour « volume », sinon en alternance. */
export function mergeLists(all: TerminalToken[][], kind: ListKind, max = 60): TerminalToken[] {
  const lists = dedupe(all.map((l) => l.filter((t) => !isRemovedToken(t.mint))));
  if (kind === "crypto") return lists.flat().sort((a, b) => (b.mcap ?? 0) - (a.mcap ?? 0)).slice(0, max);
  if (lists.length === 1) return lists[0].slice(0, max);
  if (kind === "new") return lists.flat().sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).slice(0, max);
  if (kind === "volume") return lists.flat().sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1)).slice(0, max);
  const out: TerminalToken[] = [];
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i] && out.length < max) out.push(l[i]);
  return out;
}

/**
 * Vraie capitalisation des grandes cryptos (offre en circulation × prix, CoinGecko). Sur Solana, SOL, PEPE ou DOGE sont des
 * versions « wrappées » : GeckoTerminal calcule leur capitalisation avec la petite offre du token wrappé (SOL à 765 M au lieu de
 * dizaines de milliards). On remplace donc par celle de l'actif réel.
 */
const REAL_CAP_IDS: Record<string, string> = {
  So11111111111111111111111111111111111111112: "solana",
  PEPEqnuuCDbBC89p1u9vpnP1KQ2oj1xTcQBsjt9X55m: "pepe",
  DoGEV7LASBkQbibMc5k5vKnTZoMg423GpJ5QtJEGfm7R: "dogecoin",
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": "ethereum",
  "0x4200000000000000000000000000000000000006": "ethereum",
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": "binancecoin",
};
let realCapCache: { at: number; v: Record<string, number> } | null = null;

async function realCapsById(): Promise<Record<string, number>> {
  if (realCapCache && Date.now() - realCapCache.at < 5 * 60_000) return realCapCache.v;
  try {
    const ids = [...new Set(Object.values(REAL_CAP_IDS))].join(",");
    const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_market_cap=true`, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    const j = (await r.json()) as Record<string, { usd_market_cap?: number }>;
    const v: Record<string, number> = {};
    for (const [id, x] of Object.entries(j)) if (x?.usd_market_cap && x.usd_market_cap > 0) v[id] = x.usd_market_cap;
    if (Object.keys(v).length) realCapCache = { at: Date.now(), v };
    return v;
  } catch { return realCapCache?.v ?? {}; }
}

/** Capitalisation réelle d'un mint majeur wrappé, ou null. */
export async function realCapOf(mint: string): Promise<number | null> {
  const id = REAL_CAP_IDS[mint] ?? REAL_CAP_IDS[mint.toLowerCase()];
  if (!id) return null;
  return (await realCapsById())[id] ?? null;
}

/** Remplace la capitalisation des cryptos majeures wrappées par la vraie (sur place). */
export async function applyRealCaps(tokens: TerminalToken[]): Promise<void> {
  if (!tokens.some((t) => REAL_CAP_IDS[t.mint] ?? REAL_CAP_IDS[t.mint.toLowerCase()])) return;
  const caps = await realCapsById();
  for (const t of tokens) {
    const id = REAL_CAP_IDS[t.mint] ?? REAL_CAP_IDS[t.mint.toLowerCase()];
    if (id && caps[id]) t.mcap = caps[id];
  }
}
