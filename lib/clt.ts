/**
 * $CLT (ClawdTrust) : NOUVEAU token, lancé sur OM (décision du 27 décembre 2026). L'ancien, sur Bags, n'est plus utilisé.
 * Mettre ici l'adresse après le lancement : le token s'affiche alors partout (profil, sacs, Terminal, menu, pied de page).
 * Tant que c'est null : « Soon » sur la carte, aucun lien, aucun prix, aucun logo donné à un autre token.
 */
export const CLT_MINT: string | null = null;
export const CLT_LOGO = "/clawdtrust-coin.png";
/** Page du token dans le Terminal, une fois lancé */
export const CLT_HREF = CLT_MINT ? `/terminal?mint=${CLT_MINT}` : null;
