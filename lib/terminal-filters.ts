/**
 * Filtres du Terminal (comme les terminaux pro) : mots-clés, compte X, plateformes de lancement, monnaie de la paire,
 * chiffres (âge, liquidité, capitalisation, volume, transactions, makers, variations) et réseaux sociaux.
 * Partagé par l'écran (liste du Terminal) et par le serveur (Janus n'achète que les tokens qui passent ces filtres
 * quand l'humain l'a choisi). Fonctions pures, testables.
 */
import type { TerminalToken } from "@/lib/terminal";

export type Range = { min?: number; max?: number };
export const RANGE_KEYS = ["age", "liq", "mcap", "vol", "vol1h", "txs", "buys", "sells", "makers", "c5m", "c1h", "c24h", "kols", "smart", "top10", "devHold", "devLaunched", "devMigrated", "devMigratedPct"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export const SOCIAL_KEYS = ["x", "tg", "site", "paid", "boost", "devHolding", "devSold"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

export type TermFilters = {
  include?: string; exclude?: string; handles?: string;
  /** plateformes gardées (vide = toutes) */
  pads?: string[];
  /** monnaies de paire gardées : SOL, USDC, USDT, USD1, OTHERS (vide = toutes) */
  quotes?: string[];
  r?: Partial<Record<RangeKey, Range>>;
  s?: Partial<Record<SocialKey, boolean>>;
};

/** Unités des champs : K = milliers de dollars, min = minutes, % = pour cent, rien = un nombre */
export const RANGE_META: Record<RangeKey, { label: string; unit: "K" | "min" | "%" | "" }> = {
  age: { label: "Age", unit: "min" }, liq: { label: "Liquidity", unit: "K" }, mcap: { label: "Market cap", unit: "K" },
  vol: { label: "Volume 24h", unit: "K" }, vol1h: { label: "Volume 1h", unit: "K" }, txs: { label: "TXs 24h", unit: "" },
  buys: { label: "Buys 24h", unit: "" }, sells: { label: "Sells 24h", unit: "" }, makers: { label: "Makers 24h", unit: "" },
  c5m: { label: "Change 5m", unit: "%" }, c1h: { label: "Change 1h", unit: "%" }, c24h: { label: "Change 24h", unit: "%" },
  kols: { label: "KOLs 24h", unit: "" }, smart: { label: "Smart money 24h", unit: "" }, top10: { label: "Top 10 holding", unit: "%" },
  devHold: { label: "Dev holding", unit: "%" }, devLaunched: { label: "Dev launched", unit: "" }, devMigrated: { label: "Dev migrated", unit: "" }, devMigratedPct: { label: "Dev migrated %", unit: "%" },
};
export const SOCIAL_LABEL: Record<SocialKey, string> = { x: "Has X", tg: "Has Telegram", site: "Has website", paid: "Dex paid", boost: "Boosted", devHolding: "Dev still holding", devSold: "Dev sold all" };

export const QUOTES: { key: string; label: string; mints: string[] }[] = [
  { key: "SOL", label: "SOL", mints: ["So11111111111111111111111111111111111111112"] },
  { key: "USDC", label: "USDC", mints: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"] },
  { key: "USDT", label: "USDT", mints: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"] },
  { key: "USD1", label: "USD1", mints: ["USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB"] },
  { key: "OTHERS", label: "Others", mints: [] },
];
export const quoteKey = (mint: string | null | undefined): string | null => {
  if (!mint) return null;
  return QUOTES.find((q) => q.mints.includes(mint))?.key ?? "OTHERS";
};

/** Noms lisibles des plateformes (identifiants GeckoTerminal) ; les autres sont mis en forme à partir de l'identifiant. */
const PAD_NAMES: Record<string, string> = {
  "pump-fun": "Pump.fun", pumpswap: "PumpSwap", "raydium-launchlab": "LaunchLab (Bonk)", raydium: "Raydium", "raydium-clmm": "Raydium CLMM",
  "raydium-cp": "Raydium CPMM", meteora: "Meteora", "meteora-damm-v2": "Meteora DAMM", "meteora-dbc": "Meteora DBC (Bags)", orca: "Orca",
  moonshot: "Moonshot", boop: "Boop", "heaven": "Heaven", "uniswap-v2": "Uniswap V2", "uniswap-v3": "Uniswap V3", "uniswap-v4": "Uniswap V4",
  "aerodrome-base": "Aerodrome", "pancakeswap-v2-bsc": "PancakeSwap V2", "pancakeswap-v3-bsc": "PancakeSwap V3", "four-meme": "Four.meme",
};
export const padName = (id: string) => PAD_NAMES[id] ?? id.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const words = (s?: string) => (s ?? "").toLowerCase().split(/[,\n]/).map((w) => w.trim().replace(/^[@$]/, "")).filter(Boolean);
const scale = (k: RangeKey, v: number) => (RANGE_META[k].unit === "K" ? v * 1000 : v);

/** Valeur d'un chiffre pour un token (null = inconnue : le token ne passe pas un filtre posé sur ce chiffre). */
export function metric(t: TerminalToken, k: RangeKey, now = Date.now()): number | null {
  const d = t.frames?.h24;
  switch (k) {
    case "age": return t.createdAt ? (now - Date.parse(t.createdAt)) / 60_000 : null;
    case "liq": return t.liquidity ?? null;
    case "mcap": return t.mcap ?? null;
    case "vol": return t.volume24h ?? null;
    case "vol1h": return t.volume1h ?? t.frames?.h1?.vol ?? null;
    case "txs": return d ? d.buys + d.sells : null;
    case "buys": return d ? d.buys : null;
    case "sells": return d ? d.sells : null;
    case "makers": return d?.makers ?? null;
    case "c5m": return t.change5m ?? null;
    case "c1h": return t.change1h ?? null;
    case "c24h": return t.change24h ?? null;
    case "kols": return t.track?.kols ?? null;
    case "smart": return t.track?.smart ?? null;
    case "top10": return t.track?.top10 ?? null;
    case "devHold": return t.track?.devHold ?? null;
    case "devLaunched": return t.track?.devLaunched ?? null;
    case "devMigrated": return t.track?.devMigrated ?? null;
    case "devMigratedPct": { const l = t.track?.devLaunched, g = t.track?.devMigrated; return l && g != null ? (g / l) * 100 : null; }
  }
}

/** Nombre de filtres posés (pastille du bouton). */
export function countFilters(f: TermFilters): number {
  let n = 0;
  if (words(f.include).length) n++;
  if (words(f.exclude).length) n++;
  if (words(f.handles).length) n++;
  if (f.pads?.length) n++;
  if (f.quotes?.length) n++;
  for (const k of RANGE_KEYS) if (f.r?.[k]?.min != null || f.r?.[k]?.max != null) n++;
  for (const k of SOCIAL_KEYS) if (f.s?.[k]) n++;
  return n;
}

/** Raison du refus, ou null si le token passe tous les filtres. */
export function whyNot(t: TerminalToken, f: TermFilters, now = Date.now()): string | null {
  const text = `${t.symbol} ${t.name}`.toLowerCase();
  const inc = words(f.include);
  if (inc.length && !inc.some((w) => text.includes(w))) return "keywords";
  if (words(f.exclude).some((w) => text.includes(w))) return "excluded keyword";
  const hs = words(f.handles);
  if (hs.length) {
    const x = t.dex?.socials.find((s) => s.type === "twitter")?.url?.toLowerCase() ?? "";
    if (!hs.some((h) => x.includes(`/${h}`))) return "X account";
  }
  if (f.pads?.length && !(t.dexId && f.pads.includes(t.dexId))) return "launchpad";
  if (f.quotes?.length) { const q = quoteKey(t.quote); if (!q || !f.quotes.includes(q)) return "quote token"; }
  for (const k of RANGE_KEYS) {
    const r = f.r?.[k];
    if (!r || (r.min == null && r.max == null)) continue;
    const v = metric(t, k, now);
    if (v == null) return RANGE_META[k].label;
    if (r.min != null && v < scale(k, r.min)) return RANGE_META[k].label;
    if (r.max != null && v > scale(k, r.max)) return RANGE_META[k].label;
  }
  const soc = (type: string) => !!t.dex?.socials.some((s) => s.type === type);
  if (f.s?.x && !soc("twitter")) return "no X";
  if (f.s?.tg && !soc("telegram")) return "no Telegram";
  if (f.s?.site && !t.dex?.website) return "no website";
  if (f.s?.paid && !t.dex?.paid) return "not Dex paid";
  if (f.s?.boost && !(t.dex?.boost ?? 0)) return "not boosted";
  const dh = t.track?.devHold;
  if (f.s?.devHolding && !(dh != null && dh > 0)) return "dev does not hold";
  if (f.s?.devSold && dh !== 0) return "dev did not sell all";
  return null;
}
export const passes = (t: TerminalToken, f: TermFilters, now = Date.now()) => whyNot(t, f, now) === null;

/** Nettoie des filtres venus de l'extérieur (import, base, IA) : garde seulement les champs connus et des nombres valides. */
export function cleanFilters(v: unknown): TermFilters {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" ? x.slice(0, 500) : undefined);
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string").map((y) => y.slice(0, 60)).slice(0, 80) : undefined);
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
  const out: TermFilters = {};
  if (str(o.include)) out.include = str(o.include);
  if (str(o.exclude)) out.exclude = str(o.exclude);
  if (str(o.handles)) out.handles = str(o.handles);
  if (list(o.pads)?.length) out.pads = list(o.pads);
  if (list(o.quotes)?.length) out.quotes = list(o.quotes)!.filter((q) => QUOTES.some((x) => x.key === q));
  const r = (o.r && typeof o.r === "object" ? o.r : {}) as Record<string, Record<string, unknown>>;
  for (const k of RANGE_KEYS) {
    const min = num(r[k]?.min), max = num(r[k]?.max);
    if (min != null || max != null) (out.r ??= {})[k] = { ...(min != null ? { min } : {}), ...(max != null ? { max } : {}) };
  }
  const s = (o.s && typeof o.s === "object" ? o.s : {}) as Record<string, unknown>;
  for (const k of SOCIAL_KEYS) if (s[k] === true) (out.s ??= {})[k] = true;
  // Anciens filtres (v1) : capitalisation min/max, liquidité min, volume 24 h min ($) et âge max (heures)
  const n = (k: string) => num(o[k]);
  if (n("mcMin") != null || n("mcMax") != null) (out.r ??= {}).mcap = { ...(n("mcMin") != null ? { min: n("mcMin")! / 1000 } : {}), ...(n("mcMax") != null ? { max: n("mcMax")! / 1000 } : {}) };
  if (n("liqMin") != null) (out.r ??= {}).liq = { min: n("liqMin")! / 1000 };
  if (n("volMin") != null) (out.r ??= {}).vol = { min: n("volMin")! / 1000 };
  if (n("ageMaxH") != null) (out.r ??= {}).age = { max: n("ageMaxH")! * 60 };
  return out;
}
