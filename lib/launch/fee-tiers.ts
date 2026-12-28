/**
 * Niveaux de frais d'un token Solana (Meteora DBC) : ce que paie le trader et ce que gagne le créateur.
 * Chiffres de la configuration : réduit = 1,25 % (Meteora 0,25 / créateur 0,5 / plateforme 0,5),
 * standard = 2 % (Meteora 0,4 / créateur 0,91 / plateforme 0,69). Les tokens créés avant le 28 décembre 2026 gardent 2,5 %
 * (Meteora 0,5 / créateur 0,8 / plateforme 1,2) : leurs frais sont fixés sur la blockchain. Sert à l'affichage, jamais au calcul des gains.
 */
export type SolFeeTier = "standard" | "low";

export const SOL_FEE_TIERS: Record<SolFeeTier, { total: string; creator: string }> = {
  standard: { total: "2%", creator: "0.9%" },
  low: { total: "1.25%", creator: "0.5%" },
};

/** Niveau d'un token : toute valeur inconnue ou absente = standard. */
export const feeTierOf = (v: unknown): SolFeeTier => (v === "low" ? "low" : "standard");

/** Avant cette date, le niveau standard était à 2,5 %. */
const OLD_STANDARD_BEFORE = Date.parse("2026-12-28T00:00:00Z");
const OLD_STANDARD = { total: "2.5%", creator: "0.8%" };

/** Frais d'un token déjà créé : ceux du niveau à sa date de création. */
export function tokenFees(tier: unknown, createdAt?: string | null): { total: string; creator: string } {
  const t = feeTierOf(tier);
  return t === "standard" && createdAt && Date.parse(createdAt) < OLD_STANDARD_BEFORE ? OLD_STANDARD : SOL_FEE_TIERS[t];
}
