"use client";
/**
 * Glisser de gauche à droite (ou l'inverse) pour passer d'un onglet à l'autre, sans toucher les boutons.
 * Ignoré quand le geste part d'une zone qui défile de côté (filtres, cartes), d'un graphique, d'un champ ou d'un curseur.
 */
import { useEffect } from "react";

function blocked(el: EventTarget | null): boolean {
  for (let n = el as HTMLElement | null; n && n !== document.body; n = n.parentElement) {
    if (n.dataset?.noswipe !== undefined || n.dataset?.hscroll !== undefined) return true;
    const tag = n.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "CANVAS" || tag === "svg") return true;
    if (n.scrollWidth > n.clientWidth + 4) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
  }
  return false;
}

/** `onSwipe(1)` : vers l'onglet suivant (glissé vers la gauche) ; `onSwipe(-1)` : vers le précédent. */
export function useSwipe(onSwipe: (dir: 1 | -1) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let x0 = 0, y0 = 0, t0 = 0, ok = false;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1 || blocked(e.target)) { ok = false; return; }
      ok = true; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
    };
    const end = (e: TouchEvent) => {
      if (!ok) return;
      ok = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - x0, dy = t.clientY - y0;
      // Geste franc et surtout horizontal (pas un défilement vers le bas)
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - t0 < 700) onSwipe(dx < 0 ? 1 : -1);
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    return () => { document.removeEventListener("touchstart", start); document.removeEventListener("touchend", end); };
  }, [onSwipe, enabled]);
}
