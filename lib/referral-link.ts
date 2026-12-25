/** Lien de parrainage court et lisible : https://omdot.fun/r/CODE */
export function referralUrl(code: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://omdot.fun";
  return `${origin}/r/${encodeURIComponent(code)}`;
}
