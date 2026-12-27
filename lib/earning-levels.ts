import { T } from "@/lib/i18n-mark";
/**
 * Niveaux de gains : ce que la personne a gagné sur OM (tokens lancés, marchés créés, parrainage direct).
 * Seuils et primes en $, versées en USDC ou USDT. Toutes additionnées, les primes ne dépassent jamais 5 % des gains.
 * Les mêmes chiffres sont dans la fonction SQL claim_level_rewards (tests/earning-levels.test.ts vérifie qu'ils sont identiques).
 */
export type Gift = { name: string; photos: string[]; cut?: boolean; state?: string; year?: string };
export type EarningLevel = { name: string; min: number; reward: number; share: number; colors: [string, string]; notes?: number[]; gift?: Gift };

export const EARNING_LEVELS: EarningLevel[] = [
  { name: "Puppy", min: 20, reward: 1, share: 10, colors: ["#8fd63a", "#4d9a10"], notes: [1] },
  { name: "Scout", min: 150, reward: 5, share: 12, colors: ["#ff9a5a", "#f24a10"], notes: [5] },
  { name: "Runner", min: 350, reward: 10, share: 14, colors: ["#dfe4ec", "#8d95a3"], notes: [10] },
  { name: "Tracker", min: 2_500, reward: 100, share: 16, colors: ["#ffe066", "#f0a000"], notes: [100] },
  { name: "Ranger", min: 5_000, reward: 115, share: 17, colors: ["#c9a8ff", "#8a55f0"], gift: { name: T("4G smartwatch with camera"), photos: ["montre"], state: T("Brand new") } },
  { name: "Hunter", min: 14_000, reward: 439, share: 18, colors: ["#cfe6f8", "#6f97c0"], gift: { name: T("NVIDIA, MSI or PNY graphics card"), photos: ["msi3", "t1000", "msi1", "pny", "msi2"], cut: true, state: T("Brand new") } },
  { name: "Guardian", min: 34_000, reward: 1_000, share: 20, colors: ["#8ff0ff", "#1fb6d8"], notes: [1000] },
  { name: "Sentinel", min: 58_000, reward: 1_199, share: 21, colors: ["#ffd0ec", "#ff4fa8"], gift: { name: "iPhone 18 Pro 256 GB", photos: ["iphone18"], state: T("Brand new"), year: "2026" } },
  { name: "Champion", min: 98_000, reward: 1_999, share: 22, colors: ["#c8fff0", "#10c7a0"], gift: { name: T("GeForce RTX gaming PC"), photos: ["pcrtx"], state: T("Brand new") } },
  { name: "Alpha", min: 185_000, reward: 4_349, share: 23, colors: ["#86a8ff", "#2450f0"], gift: { name: "Honda PCX", photos: ["pcx1", "pcx2", "pcx3", "pcx4", "pcx5"], state: T("Brand new"), year: "2026" } },
  { name: "Ronin", min: 340_000, reward: 7_699, share: 26, colors: ["#55555f", "#0c0c10"], gift: { name: T("Yamaha Kodiak 450 EPS quad"), photos: ["kodiak1", "kodiak2", "kodiak3", "kodiak"], state: T("Brand new"), year: "2026" } },
  { name: "Samurai", min: 675_000, reward: 16_700, share: 28, colors: ["#ff7a86", "#d5102c"], gift: { name: "Yamaha TMAX 560 Tech MAX", photos: ["tmax1", "tmax2", "tmax3", "tmax"], state: T("Brand new"), year: "2026" } },
  { name: "Shogun", min: 1_400_000, reward: 35_000, share: 30, colors: ["#d59bff", "#7a1ff0"], gift: { name: T("Mercedes-AMG GLE 63 Coupé or Toyota Camry TRD"), photos: ["gle1", "gle2", "gle3", "gle", "camry"], state: T("Used"), year: "GLE 63: 2016-2018 · Camry TRD: 2022-2024" } },
  { name: "Emperor", min: 4_200_000, reward: 137_550, share: 30, colors: ["#6ff0b0", "#0a9a58"], gift: { name: "BMW X6 M Competition", photos: ["x6m1", "x6m2", "x6m3"], state: T("Brand new"), year: "2026" } },
  { name: "Titan", min: 11_200_000, reward: 350_000, share: 30, colors: ["#86a8ff", "#1f49e8"], gift: { name: T("Lamborghini Aventador LP 700-4 or Huracán LP 610-4"), photos: ["avent1", "avent2", "avent3", "avent4", "huracan1", "huracan2"], state: T("Used"), year: "Aventador: 2012-2015 · Huracán: 2018" } },
  { name: "Omero Legend", min: 53_200_000, reward: 0, share: 30, colors: ["#ffe066", "#c98a00"], gift: { name: T("Apartment in Paris"), photos: ["ap1", "ap2", "ap3", "ap4", "ap5", "ap6", "ap7", "ap8", "ap9", "appart"] } },
];
/** Les gains comptent à partir du 27 décembre 2026 à 0 h, heure du Bénin : tout le monde part de zéro ce jour-là. */
export const LEVELS_START = "2026-12-26T23:00:00Z";
export const LAST_LEVEL = EARNING_LEVELS.length - 1;
/** Valeur du dernier cadeau, réglé avec l'admin (fourchette affichée, plafond pour la règle des 5 %) */
export const LEGEND_VALUE: [number, number] = [1_200_000, 2_100_000];
/** À partir de ce montant, l'admin donne son accord avant tout paiement */
export const REVIEW_FROM_USD = 1_000;
/** Les primes se paient à partir de ce total : les petites s'additionnent */
export const PAY_FROM_USD = 10;

/** Niveau atteint pour ces gains : -1 (aucun) à 15. */
export function levelFor(earnedUsd: number): number {
  let k = -1;
  if (Number.isFinite(earnedUsd)) EARNING_LEVELS.forEach((l, i) => { if (earnedUsd >= l.min) k = i; });
  return k;
}
/** Part des frais des filleuls à ce niveau, en % (10 % sans niveau). */
export const shareOf = (level: number) => EARNING_LEVELS[level]?.share ?? 10;
/** Primes de tous les niveaux jusqu'à celui-ci, en % des gains demandés. */
export function totalPct(level: number): number {
  const sum = EARNING_LEVELS.slice(0, level + 1).reduce((a, l, i) => a + (i === LAST_LEVEL ? LEGEND_VALUE[1] : l.reward), 0);
  return Math.floor((sum / EARNING_LEVELS[level].min) * 1000) / 10;
}
