/**
 * $AURA (Sefaco, jeu Aura City), token partenaire lancé sur le launchpad d'OM (nom on-chain « AURA », ticker « AURB »).
 * Adresse donnée par le fondateur d'OM. La remettre à null bloque le tip et réaffiche « Soon » sur la carte.
 */
export const AURA_MINT: string | null = "6fv4FDrPw8GRz8sb7Y7D2HeSdfGbRPqrPSSP5W2HUgom";
export const AURA_SITE = "https://sefaco.xyz";
export const AURA_COIN = "/aura/coin.webp";
/** Montants proposés pour un pourboire (offre de 1 milliard, donc des quantités plus grandes que pour $WARREN) */
export const AURA_TIP_AMOUNTS = [10_000, 50_000, 100_000, 500_000];
