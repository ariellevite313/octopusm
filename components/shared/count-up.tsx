"use client";

/** Solde qui défile de 0.01 jusqu'au vrai montant : très vite au début, puis de plus en plus doucement à la fin. */
import { useEffect, useRef } from "react";
import { countValue } from "@/lib/ui/count";
import { calmMotion } from "@/lib/ui/spring";

const MS = 2200;
export function CountUp({ value, format }: { value: number; format: (n: number, done: boolean) => string }) {
  const ref = useRef<HTMLSpanElement>(null), fmt = useRef(format);
  fmt.current = format;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (calmMotion() || !(value > 0.01)) { el.textContent = fmt.current(value, true); return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / MS);
      el.textContent = fmt.current(countValue(value, t), t >= 1);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  // Le vrai montant est lu tout de suite par les lecteurs d'écran
  return <><span ref={ref} aria-hidden>{format(value > 0.01 ? 0.01 : value, false)}</span><span className="sr-only">{format(value, true)}</span></>;
}
