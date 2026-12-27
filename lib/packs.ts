/**
 * Packs Omero : on paie un pack en Omero, on l'ouvre, on gagne un montant d'Omero selon la rareté tirée.
 * Mêmes chances pour tous les packs, gains proportionnels au prix (retour moyen ≈ 92 % du prix).
 * Le tirage se fait sur le serveur (crypto), le résultat est enregistré avec son tirage.
 */
export type Rarity = "common" | "rare" | "epic" | "legendary";
export type PackId = "starter" | "rookie" | "elite" | "master" | "gold" | "legendary";
export type PackDef = { id: PackId; name: string; color: "green" | "blue" | "red" | "orange" | "yellow" | "black"; hex: string; /** Lumière du fond, plus profonde que la couleur du sachet */ glow: string; price: number };

export const ODDS: { rarity: Rarity; chance: number; mult: number }[] = [
  { rarity: "common", chance: 0.70, mult: 0.5 },
  { rarity: "rare", chance: 0.22, mult: 1.2 },
  { rarity: "epic", chance: 0.07, mult: 3 },
  { rarity: "legendary", chance: 0.01, mult: 10 },
];

export const RARITY_COLOR: Record<Rarity, string> = { common: "#9ca3af", rare: "#3b82f6", epic: "#a855f7", legendary: "#f5c542" };

export const PACKS: PackDef[] = [
  { id: "starter", name: "Starter Pack", color: "green", hex: "#22c55e", glow: "#1fae2e", price: 10_000 },
  { id: "rookie", name: "Rookie Pack", color: "blue", hex: "#2f7bf5", glow: "#1c5fe8", price: 20_000 },
  { id: "elite", name: "Elite Pack", color: "red", hex: "#ef2b2b", glow: "#c81414", price: 50_000 },
  { id: "master", name: "Master Pack", color: "orange", hex: "#f26a12", glow: "#d9560a", price: 100_000 },
  { id: "gold", name: "Gold Pack", color: "yellow", hex: "#f5c518", glow: "#b98a06", price: 200_000 },
  { id: "legendary", name: "Legendary Pack", color: "black", hex: "#3a3a44", glow: "#5b2fa8", price: 500_000 },
];

/** Pack gratuit du jour (onglet Missions) : un Starter toutes les 24 h, pour ceux qui ont déjà gagné 10 000 Omero */
export const FREE_PACK: PackId = "starter";
export const FREE_PACK_NEED = 10_000;

export const packOf = (id: unknown) => PACKS.find((p) => p.id === id) ?? null;
export const rewardOf = (p: PackDef, r: Rarity) => Math.round(p.price * (ODDS.find((o) => o.rarity === r)?.mult ?? 0));
export const maxWin = (p: PackDef) => rewardOf(p, "legendary");

/** Rareté pour un tirage entre 0 et 999 999 */
export function rarityFor(roll: number): Rarity {
  let acc = 0;
  for (const o of ODDS) { acc += o.chance * 1_000_000; if (roll < acc) return o.rarity; }
  return "common";
}

/** Pack offert à chaque niveau de gains atteint, tiré au sort : chances en % */
export const GIFT_ODDS: [PackId, number][] = [["starter", 40], ["rookie", 25], ["elite", 17], ["master", 10], ["gold", 6], ["legendary", 2]];
/** Pack pour un tirage entre 0 et 99 */
export function giftFor(roll: number): PackId {
  let acc = 0;
  for (const [id, c] of GIFT_ODDS) { acc += c; if (roll < acc) return id; }
  return "starter";
}
