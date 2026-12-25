/** Ressort amorti (menu liquide, boutons en silicone). `z` : amortissement, 1 = sans rebond, 0.3 = rebond doux. */
export type Spring = { x: number; v: number; to: number };
export const spring = (x = 0): Spring => ({ x, v: 0, to: x });

/** Avance le ressort de `dt` secondes par petits pas (stable même si le téléphone saute des images). Vrai s'il est au repos. */
export function stepSpring(s: Spring, dt: number, k: number, z: number, eps = 0.002): boolean {
  let left = Math.min(Math.max(dt, 0), 0.064);
  const c = 2 * z * Math.sqrt(k);
  while (left > 0) {
    const h = Math.min(left, 1 / 240);
    s.v += (k * (s.to - s.x) - c * s.v) * h;
    s.x += s.v * h;
    left -= h;
  }
  if (Math.abs(s.to - s.x) < eps && Math.abs(s.v) < eps * 10) { s.x = s.to; s.v = 0; return true; }
  return false;
}

export const calmMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
