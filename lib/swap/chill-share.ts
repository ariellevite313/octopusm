/** Part des frais versée au détenteur, sans @solana/web3.js (utilisé par le fil). */
export const CHILL_SHARE_BPS = 12;           // part maximale : 40 % de 30 bps (niveau Rouge)
/**
 * Part du détenteur selon son niveau Omero, en bps des 30 bps de frais (de 10 % à 40 %).
 * Index : -1 = pas encore de niveau, 0 = Bleu … 4 = Rouge.
 */
export const CHILL_SHARE_BY_LEVEL = [3, 3, 6, 8, 10, 12] as const;   // aucun, Bleu, Vert, Jaune, Orange, Rouge
export const chillShareBps = (levelIdx: number) => CHILL_SHARE_BY_LEVEL[Math.max(-1, Math.min(4, levelIdx)) + 1];
/** Même part, en pourcentage des frais (pour l'affichage et les réseaux EVM/Arc) */
export const chillSharePct = (levelIdx: number) => Math.round((chillShareBps(levelIdx) / 30) * 100);
