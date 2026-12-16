"use client";

/**
 * Plein écran en défilant (téléphone et tablette) : en descendant, le haut du site et le menu du bas s'effacent ;
 * en remontant, ils reviennent. Pose data-chrome="hidden" sur <html>, le reste est en CSS (globals.css).
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function ScrollChrome() {
  const pathname = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.chrome = "shown"; // nouvelle page : tout est visible
    // Hauteur réelle du haut du site : les barres d'onglets collées dessous montent d'autant quand il part
    const measure = () => {
      const h = document.querySelector<HTMLElement>("header.chrome-top");
      const px = h && h.offsetParent !== null ? h.getBoundingClientRect().height : 0;
      if (px) root.style.setProperty("--chrome-top-h", `${Math.round(px)}px`);
    };
    measure();
    window.addEventListener("resize", measure);
    let last = window.scrollY;
    let ticking = false;
    let stop: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      // Pendant le défilement, les animations décoratives sont en pause (voir globals.css)
      if (!root.dataset.scrolling) root.dataset.scrolling = "1";
      clearTimeout(stop);
      stop = setTimeout(() => { delete root.dataset.scrolling; }, 180);
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const d = y - last;
        if (y < 64) root.dataset.chrome = "shown";
        else if (d > 8) root.dataset.chrome = "hidden";
        else if (d < -8) root.dataset.chrome = "shown";
        if (Math.abs(d) > 8 || y < 64) last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", measure); clearTimeout(stop); delete root.dataset.scrolling; root.dataset.chrome = "shown"; };
  }, [pathname]);
  return null;
}
