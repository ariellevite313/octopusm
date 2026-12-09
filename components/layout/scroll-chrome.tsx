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
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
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
    return () => { window.removeEventListener("scroll", onScroll); root.dataset.chrome = "shown"; };
  }, [pathname]);
  return null;
}
