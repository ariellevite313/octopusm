"use client";

/**
 * Surface en silicone transparent : le doigt l'enfonce (creux à l'endroit touché, bords qui gonflent),
 * puis elle rebondit en douceur au relâchement. À mettre DANS un bouton : elle écoute les touchers de son bouton.
 */
import { useEffect, useRef } from "react";
import { calmMotion, spring, stepSpring } from "@/lib/ui/spring";

export function Silicone({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current, btn = el?.closest("button");
    if (!el || !btn) return;
    const p = spring(0);
    let raf = 0, last = 0, downAt = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const frame = (now: number) => {
      const rest = stepSpring(p, last ? (now - last) / 1000 : 1 / 60, p.to ? 420 : 210, p.to ? 0.62 : 0.26);
      last = now;
      el.style.setProperty("--p", p.x.toFixed(4));
      // Creux visible seulement quand la matière est enfoncée (au rebond, p passe sous zéro)
      el.style.setProperty("--dent", Math.min(1, Math.max(0, p.x)).toFixed(3));
      if (rest) { raf = 0; last = 0; } else raf = requestAnimationFrame(frame);
    };
    const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
    const down = (e: PointerEvent) => {
      if (calmMotion()) return;
      const r = btn.getBoundingClientRect();
      const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      el.style.setProperty("--fx", `${(fx * 100).toFixed(1)}%`); el.style.setProperty("--fy", `${(fy * 100).toFixed(1)}%`);
      el.style.setProperty("--tx", (fx - 0.5).toFixed(3)); el.style.setProperty("--ty", (fy - 0.5).toFixed(3));
      clearTimeout(timer); downAt = performance.now(); p.to = 1; run();
    };
    // Toucher très bref : la matière a quand même le temps de s'enfoncer avant de rebondir
    const up = () => { if (p.to === 0) return; clearTimeout(timer); timer = setTimeout(() => { p.to = 0; run(); }, Math.max(0, 120 - (performance.now() - downAt))); };
    btn.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { btn.removeEventListener("pointerdown", down); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); cancelAnimationFrame(raf); clearTimeout(timer); };
  }, []);
  return <span ref={ref} className={`silicone ${className}`}><span className="silicone-core">{children}</span></span>;
}
