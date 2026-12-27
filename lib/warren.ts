/** $WARREN : token Solana utilisé pour les pourboires entre utilisateurs (0 % pour OM). Code partagé navigateur / serveur. */
export const WARREN_MINT = "F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4";
export const WARREN_SYMBOL = "WARREN";
/** Offre totale de $WARREN */
export const WARREN_SUPPLY = 21_000_000;
/** Montants proposés pour un pourboire (en $WARREN) */
export const WARREN_TIP_AMOUNTS = [10, 100, 500, 1_000, 5_000];
/** Tokens vérifiés par OM en plus de Jupiter (pastille bleue dans le Terminal) */
export const OM_VERIFIED_MINTS = new Set<string>([WARREN_MINT]);
