/** Avancement de 0 à 1 : 90 % du chemin en un tiers du temps, puis une longue arrivée en douceur */
export const countEase = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(1 - Math.max(0, t), 5.5));
export const countValue = (to: number, t: number) => (to <= 0.01 || t >= 1 ? to : 0.01 + (to - 0.01) * countEase(t));

/** Montant de la carte : deux décimales pendant le défilement des petits nombres, puis le vrai montant */
export const cardAmount = (n: number, done: boolean) =>
  done ? (n >= 1e9 ? `${+(n / 1e9).toFixed(2)}B` : n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 4 }))
    : n < 100 ? n.toFixed(2) : n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : Math.floor(n).toLocaleString("en-US");
