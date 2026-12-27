/**
 * Offres (max supply) possibles au lancement sur Solana. L'offre est fixée par la config Meteora : il en faut donc une par offre
 * (scripts/create-supply-configs.mjs). La capitalisation de départ et celle de graduation restent les mêmes ; seul le prix d'un token change.
 */
export const DEFAULT_SUPPLY = 1_000_000_000;
export const SUPPLIES = [500_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000, 500_000_000, DEFAULT_SUPPLY] as const;
export type SupplyConfigs = Record<string, { standard?: string; low?: string }>;

/** Lit DBC_SUPPLY_CONFIGS ({"500000":{"standard":"adresse","low":"adresse"},…}). Une valeur illisible : aucune offre en plus. */
export function parseSupplyConfigs(raw: string | undefined): SupplyConfigs {
  try {
    const j = JSON.parse(raw || "{}") as SupplyConfigs;
    const ok = (a: unknown): a is string => typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
    return Object.fromEntries(Object.entries(j ?? {}).filter(([k]) => (SUPPLIES as readonly number[]).includes(Number(k)))
      .map(([k, v]) => [k, { ...(ok(v?.standard) ? { standard: v.standard } : {}), ...(ok(v?.low) ? { low: v.low } : {}) }]));
  } catch { return {}; }
}

/** Offres qu'on peut choisir pour ce niveau de frais (1 milliard toujours possible). */
export const suppliesFor = (c: SupplyConfigs, tier: "standard" | "low"): number[] => SUPPLIES.filter((n) => n === DEFAULT_SUPPLY || !!c[String(n)]?.[tier]);

/** Config Meteora de cette offre, ou null (1 milliard : la config habituelle s'applique). */
export const supplyConfig = (c: SupplyConfigs, supply: number, tier: "standard" | "low"): string | null => c[String(supply)]?.[tier] ?? null;

export const supplyLabel = (n: number) => (n >= 1e9 ? `${n / 1e9}B` : n >= 1e6 ? `${n / 1e6}M` : `${n / 1e3}K`);
