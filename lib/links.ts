/** Liens dans un texte : http(s)://… et les domaines nus (omdot.fun, x.com/…). */
export const LINK_RE = /(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:fun|com|io|xyz|org|net|app|dev|so|gg|co|me|ai|fi|finance|money|trade|exchange)(?:\/[^\s<>"']*[^\s<>"'.,;:!?)\]])?)/gi;

export const full = (p: string) => (/^https?:/i.test(p) ? p : `https://${p}`);

/** Premier lien du texte, en adresse complète (pour l'aperçu) */
export function firstLink(text: string): string | null {
  const m = text.match(LINK_RE);
  return m ? full(m[0]) : null;
}

