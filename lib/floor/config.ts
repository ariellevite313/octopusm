/**
 * OM Floor, levée de fonds avec coffre. BROUILLON : pas déployé, pas visible du public.
 * Tant que `ENABLED` est false, rien ne s'affiche côté public et aucune adresse de programme n'est utilisée.
 */
export const FLOOR = {
  /** Mettre à true seulement après les audits et le déploiement. */
  ENABLED: false,
  /** Program ID (devnet d'abord). Vide tant que rien n'est déployé. */
  programId: "",
  redeemFeeBps: 200, // 2 % du rachat restent dans le coffre
  dailyOutBps: 1_000, // 10 % max par 24 h
  minFloorBps: 5_000, // au moins 50 % de la levée va au coffre
  vestingDays: 180, // part du projet versée peu à peu
} as const;
