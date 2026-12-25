"use client";

/**
 * Onglets du menu du bas en verre liquide : au toucher, la pastille se gonfle en lentille de verre qui dépasse un peu
 * du menu, glisse jusqu'à l'onglet touché en s'étirant, puis se repose. Les icônes pleines n'existent que sous la
 * lentille (couche du dessus découpée à sa forme) : elles se remplissent donc au passage du verre.
 */
import { useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { calmMotion, spring, stepSpring } from "@/lib/ui/spring";

export type LiquidTab = { href: string; label: string; tour: string; icon: React.ReactNode; iconOn: React.ReactNode };
const PAD = 6, GAP = 4;

export function LiquidTabs({ tabs, active }: { tabs: LiquidTab[]; active: number }) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef({ x: spring(-1), lift: spring(0), raf: 0, last: 0, w: 0, held: false, back: undefined as ReturnType<typeof setTimeout> | undefined });
  const n = tabs.length;

  const paint = useCallback(() => {
    const el = box.current, s = st.current;
    if (!el || !s.w) return;
    const H = el.clientHeight, seg = (s.w - PAD * 2 - (n - 1) * GAP) / n;
    const lift = Math.max(-0.15, s.lift.x), up = Math.max(0, lift);
    // Étirement dans le sens du mouvement, et la lentille s'amincit un peu quand elle file (volume constant)
    const stretch = Math.min(26, Math.abs(s.x.v) * seg * 0.028);
    const w = seg + stretch + lift * 5, h = H - PAD * 2 + lift * 18 - stretch * 0.22;
    const left = PAD + s.x.x * (seg + GAP) + seg / 2 - w / 2, top = (H - h) / 2;
    const set = (k: string, v: string) => el.style.setProperty(k, v);
    set("--l", `${left.toFixed(2)}px`); set("--t", `${top.toFixed(2)}px`); set("--w", `${w.toFixed(2)}px`); set("--h", `${h.toFixed(2)}px`);
    set("--r", `${(el.clientWidth - left - w).toFixed(2)}px`);
    set("--lift", Math.min(1, up).toFixed(3));
  }, [n]);

  const run = useCallback(() => {
    const s = st.current;
    if (s.raf) return;
    s.last = 0;
    const frame = (now: number) => {
      const dt = s.last ? (now - s.last) / 1000 : 1 / 60;
      s.last = now;
      const a = stepSpring(s.x, dt, 230, 0.78);
      // Gonflée tant que le doigt appuie ou que la lentille est loin de son onglet
      s.lift.to = s.held || Math.abs(s.x.to - s.x.x) > 0.12 ? 1 : 0;
      const b = stepSpring(s.lift, dt, s.lift.to ? 520 : 240, s.lift.to ? 0.75 : 0.5);
      paint();
      s.raf = a && b && !s.held ? 0 : requestAnimationFrame(frame);
    };
    s.raf = requestAnimationFrame(frame);
  }, [paint]);

  const goTo = useCallback((i: number) => {
    const s = st.current;
    if (i < 0) return;
    // Premier affichage, ou animations réduites : posée directement
    if (s.x.to < 0 || calmMotion()) { s.x = spring(i); s.lift = spring(0); paint(); return; }
    s.x.to = i; run();
  }, [paint, run]);

  useEffect(() => { clearTimeout(st.current.back); goTo(active); }, [active, goTo]);
  useEffect(() => {
    const el = box.current, s = st.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { s.w = el.clientWidth; paint(); });
    s.w = el.clientWidth; paint(); ro.observe(el);
    const up = () => { s.held = false; };
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { ro.disconnect(); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); cancelAnimationFrame(s.raf); s.raf = 0; clearTimeout(s.back); };
  }, [paint]);

  // Doigt posé : le verre se gonfle tout de suite sous l'onglet actif
  const press = () => { if (calmMotion() || active < 0) return; st.current.held = true; run(); };
  // La lentille part dès le toucher, sans attendre la page ; elle revient si la page ne s'est pas ouverte
  const tap = (i: number) => { if (active < 0) return; goTo(i); clearTimeout(st.current.back); if (i !== active) st.current.back = setTimeout(() => goTo(active), 8000); };

  const cell = "relative flex h-14 flex-1 items-center justify-center rounded-full";
  return (
    <div ref={box} className="nav-pill nav-tabs relative flex-1" onPointerDown={press}>
      <div className={`flex p-1.5 ${active >= 0 ? "nav-dim" : ""}`} style={{ gap: GAP }}>
      {tabs.map((t, i) => (
        <Link key={t.href} href={t.href} data-tour={t.tour} aria-current={i === active ? "page" : undefined} draggable={false}
          onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) tap(i); }} className={`${cell} text-muted-foreground`}>
          {t.icon}<span className="sr-only">{t.label}</span>
        </Link>
      ))}
      </div>
      {active >= 0 && <>
        <span aria-hidden className="nav-lens" />
        <div aria-hidden className="nav-lit pointer-events-none absolute inset-0 flex p-1.5 text-foreground" style={{ gap: GAP }}>
          {tabs.map((t) => <span key={t.href} className={cell}><span className="nav-lit-ico">{t.iconOn}</span></span>)}
        </div>
      </>}
    </div>
  );
}
