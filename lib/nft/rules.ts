/**
 * Règles d'une collection NFT : token de paiement choisi par l'autorité, et prix plancher en SOL qui monte
 * chaque année (hausse composée depuis la date de départ). Sur OM, aucune mise en vente ni vente sous ce plancher.
 * Les prix en USDC ou en token sont comparés en dollars (prix DexScreener du moment).
 */
import { createAdminClient } from "@/lib/supabase/server";
import { bestPair } from "@/lib/swap/jup-trigger";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;
const SOL = "So11111111111111111111111111111111111111112";
const YEAR_MS = 365.25 * 24 * 3600_000;

export type CollectionRules = { collection: string; pay_mint: string | null; pay_symbol: string | null; floor_sol: number | null; growth_pct: number; floor_start: string };

export async function getRules(collection: string): Promise<CollectionRules | null> {
  const { data } = await db().from("nft_collection_rules").select("collection, pay_mint, pay_symbol, floor_sol, growth_pct, floor_start").eq("collection", collection).maybeSingle();
  return data ? { ...data, floor_sol: data.floor_sol != null ? Number(data.floor_sol) : null, growth_pct: Number(data.growth_pct ?? 0) } : null;
}

/** Plancher du moment en SOL : floor × (1 + hausse)^(années écoulées). Pur, testable. */
export function floorNow(r: Pick<CollectionRules, "floor_sol" | "growth_pct" | "floor_start">, now = Date.now()): number | null {
  if (r.floor_sol == null) return null;
  const years = Math.max(0, (now - Date.parse(r.floor_start)) / YEAR_MS);
  return Math.round(r.floor_sol * (1 + r.growth_pct / 100) ** years * 1e6) / 1e6;
}

/** Prix en dollars d'une unité de la monnaie (SOL, USDC, ou un token). null si inconnu. */
export async function usdOf(cur: string): Promise<number | null> {
  if (cur === "USDC" || cur === "OMUSD") return 1;
  const p = await bestPair(cur === "SOL" ? SOL : cur).catch(() => null);
  return p?.price && p.price > 0 ? p.price : null;
}

/** Message d'erreur si le prix est sous le plancher de la collection, sinon null. */
export async function floorBlock(collection: string, price: number, cur: string): Promise<string | null> {
  const r = await getRules(collection).catch(() => null);
  if (!r) return null;
  const f = floorNow(r);
  if (f == null) return null;
  if (cur === "SOL") return price + 1e-9 < f ? `The minimum price for this collection is ${f} SOL` : null;
  const [a, b] = await Promise.all([usdOf(cur), usdOf("SOL")]);
  if (a == null || b == null) return "Price check unavailable right now, list in SOL or try again";
  return price * a + 1e-9 < f * b ? `The minimum price for this collection is ${f} SOL (about $${(f * b).toFixed(2)})` : null;
}

/** Remplace l'adresse d'un token de paiement par son symbole pour l'affichage (currency_mint garde l'adresse). */
export async function withSymbols<T extends { currency: string }>(rows: T[]): Promise<(T & { currency_mint?: string })[]> {
  const mints = [...new Set(rows.map((r) => r.currency).filter((c) => c !== "SOL" && c !== "USDC" && c !== "OMUSD"))];
  if (!mints.length) return rows;
  const { data } = await db().from("nft_collection_rules").select("pay_mint, pay_symbol").in("pay_mint", mints);
  const sym = new Map(((data ?? []) as { pay_mint: string; pay_symbol: string | null }[]).map((x) => [x.pay_mint, x.pay_symbol]));
  return rows.map((r) => (r.currency === "SOL" || r.currency === "USDC" || r.currency === "OMUSD" ? r : { ...r, currency: sym.get(r.currency) || `${r.currency.slice(0, 4)}…`, currency_mint: r.currency }));
}

/** Collection Omero (lancement à venir) : 1 SOL au lancement, plancher qui monte de 10 % par an. */
export const OMERO_RULES = { floor_sol: 1, growth_pct: 10 } as const;
