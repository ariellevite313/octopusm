/**
 * Bordures d'avatar gagnées uniquement en tradant sur OM (Terminal et pages token).
 * Chaque bordure demande un exploit mesuré sur ses swaps OM qui paient les frais OM (au moins 0,2 %) :
 * les paires majeures à 0,03 % ne comptent pas, pour qu'on ne puisse pas gonfler ses chiffres à bas prix.
 * Chaque bordure a son propre dessin (aucune n'en partage un avec une autre).
 */
export type BorderTier = "legendary" | "epic" | "rare" | "common";
export type TradeStats = { trades: number; volume: number; tokens: number; maxTrade: number; days: number; buys: number; sells: number; chains: number };
type Metric = keyof TradeStats;
export type BorderStyle = "solid" | "double" | "dash" | "dots" | "ticks" | "gems" | "spikes" | "chain" | "flame" | "laurel" | "crown" | "orbit"
  | "wave" | "rings3" | "hex" | "comet" | "sun" | "bubbles" | "petals" | "bolt" | "scales" | "split";

export type TradeBorder = {
  id: string; name: string; tier: BorderTier; metric: Metric; need: number;
  /** Texte de l'exploit, en anglais (traduit à l'affichage), {n} = le nombre */
  req: string;
  style: BorderStyle; colors: [string, string];
};

export const TIER_COLOR: Record<BorderTier, string> = { legendary: "#f5c542", epic: "#a855f7", rare: "#3b82f6", common: "#22c55e" };
export const TIERS: BorderTier[] = ["legendary", "epic", "rare", "common"];

export const TRADE_BORDERS: TradeBorder[] = [
  // Légendaires
  { id: "market_maker", name: "Market Maker", tier: "legendary", metric: "volume", need: 1_000_000, req: "${n} traded on OM", style: "crown", colors: ["#fff1a8", "#d99a0b"] },
  { id: "legend", name: "Trading Legend", tier: "legendary", metric: "trades", need: 20_000, req: "{n} trades on OM", style: "laurel", colors: ["#ffe58a", "#c8860a"] },
  { id: "year_trenches", name: "Year in the Trenches", tier: "legendary", metric: "days", need: 365, req: "{n} days of trading", style: "flame", colors: ["#ffd36b", "#ff6a00"] },
  { id: "whale_king", name: "Whale King", tier: "legendary", metric: "maxTrade", need: 100_000, req: "One trade of ${n}", style: "orbit", colors: ["#fff6c8", "#e0a818"] },
  // Épiques
  { id: "machine", name: "Machine", tier: "epic", metric: "trades", need: 5_000, req: "{n} trades on OM", style: "ticks", colors: ["#e9d5ff", "#9333ea"] },
  { id: "whale", name: "Whale", tier: "epic", metric: "volume", need: 100_000, req: "${n} traded on OM", style: "wave", colors: ["#c4b5fd", "#7c3aed"] },
  { id: "high_roller", name: "High Roller", tier: "epic", metric: "maxTrade", need: 10_000, req: "One trade of ${n}", style: "gems", colors: ["#f0abfc", "#a21caf"] },
  { id: "caught_em_all", name: "Caught 'Em All", tier: "epic", metric: "tokens", need: 200, req: "{n} different tokens traded", style: "chain", colors: ["#d8b4fe", "#6d28d9"] },
  { id: "veteran", name: "Trench Veteran", tier: "epic", metric: "days", need: 100, req: "{n} days of trading", style: "rings3", colors: ["#e9d5ff", "#8b5cf6"] },
  { id: "multichain", name: "Multichain", tier: "epic", metric: "chains", need: 3, req: "Trade on {n} chains", style: "hex", colors: ["#c4b5fd", "#4f46e5"] },
  // Rares
  { id: "professional", name: "Professional", tier: "rare", metric: "trades", need: 1_000, req: "{n} trades on OM", style: "comet", colors: ["#bfdbfe", "#2563eb"] },
  { id: "shark", name: "Shark", tier: "rare", metric: "volume", need: 10_000, req: "${n} traded on OM", style: "spikes", colors: ["#93c5fd", "#1d4ed8"] },
  { id: "big_bet", name: "Big Bet", tier: "rare", metric: "maxTrade", need: 1_000, req: "One trade of ${n}", style: "sun", colors: ["#a5f3fc", "#0891b2"] },
  { id: "degen", name: "Degen", tier: "rare", metric: "tokens", need: 50, req: "{n} different tokens traded", style: "bubbles", colors: ["#bae6fd", "#0284c7"] },
  { id: "month", name: "Perfect Month", tier: "rare", metric: "days", need: 30, req: "{n} days of trading", style: "petals", colors: ["#bfdbfe", "#3b82f6"] },
  { id: "profit_taker", name: "Profit Taker", tier: "rare", metric: "sells", need: 100, req: "{n} sells on OM", style: "bolt", colors: ["#93c5fd", "#2563eb"] },
  // Communes
  { id: "first_trade", name: "First Trade", tier: "common", metric: "trades", need: 1, req: "Your first trade on OM", style: "solid", colors: ["#bbf7d0", "#16a34a"] },
  { id: "regular", name: "Regular", tier: "common", metric: "trades", need: 100, req: "{n} trades on OM", style: "dots", colors: ["#bbf7d0", "#22c55e"] },
  { id: "small_fish", name: "Small Fish", tier: "common", metric: "volume", need: 1_000, req: "${n} traded on OM", style: "scales", colors: ["#a7f3d0", "#059669"] },
  { id: "explorer", name: "Explorer", tier: "common", metric: "tokens", need: 10, req: "{n} different tokens traded", style: "dash", colors: ["#d9f99d", "#65a30d"] },
  { id: "week_one", name: "Week One", tier: "common", metric: "days", need: 7, req: "{n} days of trading", style: "double", colors: ["#bbf7d0", "#15803d"] },
  { id: "sniper", name: "Sniper", tier: "common", metric: "buys", need: 50, req: "{n} buys on OM", style: "split", colors: ["#bef264", "#4d7c0f"] },
];

export const borderOf = (id: string | null | undefined) => TRADE_BORDERS.find((b) => b.id === id) ?? null;
export const isBorderId = (v: unknown): v is string => typeof v === "string" && TRADE_BORDERS.some((b) => b.id === v);
export const unlockedBorders = (s: TradeStats) => TRADE_BORDERS.filter((b) => s[b.metric] >= b.need).map((b) => b.id);
export const EMPTY_STATS: TradeStats = { trades: 0, volume: 0, tokens: 0, maxTrade: 0, days: 0, buys: 0, sells: 0, chains: 0 };

const compact = (n: number) => (n >= 1e6 ? `${n / 1e6}M` : n >= 1e3 ? `${n / 1e3}K` : String(n));
/** Exploit lisible : « $10K traded on OM » (le texte passe par tr() avant) */
export const reqText = (b: TradeBorder, translated: string) => translated.replace("{n}", compact(b.need));
