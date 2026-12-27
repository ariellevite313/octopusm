/**
 * Petite version d'une image de notre stockage (photos de profil, logos), faite et gardée par le site (/_next/image).
 * Une photo de 850 Ko affichée en 40 px arrive ainsi en 1 à 5 Ko. Les autres adresses (externes, blob:, data:) et les GIF
 * animés sont rendus tels quels.
 */
const OURS = /^https:\/\/db\.omdot\.fun\/storage\/v1\/object\/public\//;
const WIDTHS = [64, 128, 256, 384, 640] as const;

/** `css` : taille affichée en pixels CSS (l'image est prévue pour les écrans à haute densité). */
export function thumb<T extends string | null | undefined>(src: T, css = 48): T | string {
  if (!src || !OURS.test(src) || /\.(gif|svg)(\?|$)/i.test(src)) return src;
  const w = WIDTHS.find((x) => x >= css * 2.5) ?? 640;
  return `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;
}
