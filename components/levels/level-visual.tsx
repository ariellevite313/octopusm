"use client";

/** Image d'un niveau : billets en 3D à tourner au doigt, ou photos du cadeau qui glissent de gauche à droite. */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { EARNING_LEVELS } from "@/lib/earning-levels";
import { attachNotes, last } from "@/components/levels/notes-3d";

const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
/** Largeur / hauteur des photos (la case prend la plus haute, chaque photo reste entière) */
const RATIO: Record<string, number> = { ap1: 1.333, ap2: 0.75, ap3: 0.75, ap4: 1.333, ap5: 0.75, ap6: 0.75, ap7: 0.75, ap8: 0.75, ap9: 0.75, appart: 1.538, avent1: 1.499, avent2: 1.509, avent3: 1.5, avent4: 1.499, camry: 1.781, gle: 1.333, gle1: 1.465, gle2: 1.465, gle3: 1.465, huracan1: 1.501, huracan2: 1.5, iphone18: 1.905, kodiak: 1.648, kodiak1: 1.499, kodiak2: 1.333, kodiak3: 1.501, montre: 1.905, msi1: 1.866, msi2: 1.332, msi3: 2.25, pcrtx: 0.965, pcx1: 1.333, pcx2: 1.333, pcx3: 1.333, pcx4: 1.333, pcx5: 1.69, pny: 1.185, t1000: 2.091, tmax: 1.78, tmax1: 1.333, tmax2: 1.501, tmax3: 1.256, x6m1: 1.781, x6m2: 1.778, x6m3: 1.781 };
/** Le doigt vient de tourner un billet ou de changer de photo : ce geste n'ouvre pas les détails. */
export const justSwiped = () => performance.now() - last.swipe < 350;

function Notes({ bills, index, free }: { bills: number[]; index: number; free: boolean }) {
  const { tr } = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const [flat, setFlat] = useState(false);
  const key = bills.join(",");
  useEffect(() => {
    if (ref.current && !attachNotes(ref.current, key.split(",").map(Number), index, free, () => setFlat(true))) setFlat(true);
  }, [key, index, free]);
  const label = tr("{n} dollars in notes, turn it with your finger", { n: String(bills.reduce((a, b) => a + b, 0)) });
  // eslint-disable-next-line @next/next/no-img-element
  if (flat) return <div className="flat"><img src={`/levels/usd${bills[0]}.webp`} alt={label} /></div>;
  return <canvas ref={ref} className={`b3 ${bills.length < 2 ? "one" : ""}`} role="img" aria-label={label} />;
}

function Photos({ photos, name, cut }: { photos: string[]; name: string; cut?: boolean }) {
  const { tr } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  const st = useRef({ c: 0, moving: false, at: 0, vis: false, x: null as number | null, y: 0 });
  const n = photos.length;
  const go = useRef((_: number) => {});
  useEffect(() => {
    const s = st.current;
    go.current = (d: number) => {
      const spans = box.current?.querySelectorAll<HTMLElement>("span");
      if (s.moving || !spans?.length) return;
      s.at = performance.now();
      const a = spans[s.c], next = (s.c + d + n) % n, b = spans[next];
      s.c = next; s.moving = true;
      const o = { duration: calm() ? 0 : 750, easing: "cubic-bezier(.45,.05,.2,1)" };
      a.style.visibility = b.style.visibility = "visible";
      b.animate([{ transform: `translateX(${-101 * d}%)` }, { transform: "none" }], o);
      const out = a.animate([{ transform: "none" }, { transform: `translateX(${101 * d}%)` }], o);
      out.onfinish = out.oncancel = () => { a.style.visibility = b.style.visibility = ""; s.moving = false; };
      setCur(next);
    };
    if (n < 2 || calm() || !box.current) return;
    s.at = performance.now();
    const io = new IntersectionObserver((es) => { s.vis = es[0].isIntersecting; }, { threshold: 0.35 });
    io.observe(box.current);
    const t = setInterval(() => { if (s.vis && !document.hidden && performance.now() - s.at > 3200) go.current(1); }, 300);
    return () => { clearInterval(t); io.disconnect(); };
  }, [n]);
  // eslint-disable-next-line @next/next/no-img-element
  if (n < 2) return <div className="ph"><img src={`/levels/${photos[0]}.webp`} alt={name} loading="lazy" /></div>;
  return (
    <div ref={box} className={`ph sl ${cut ? "cut" : ""}`} style={{ aspectRatio: Math.max(1, Math.min(...photos.map((p) => RATIO[p] ?? 1.33))) }}
      onPointerDown={(e) => { st.current.x = e.clientX; st.current.y = e.clientY; }} onPointerCancel={() => { st.current.x = null; }}
      onPointerUp={(e) => {
        const s = st.current; if (s.x === null) return;
        const d = e.clientX - s.x; s.x = null;
        if (Math.abs(d) > 32 && Math.abs(d) > Math.abs(e.clientY - s.y)) { last.swipe = performance.now(); go.current(d > 0 ? 1 : -1); }
      }}>
      {photos.map((p, i) => (
        <span key={p} className={i === cur ? "on" : ""}>
          <i style={{ backgroundImage: `url(/levels/${p}.webp)` }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/levels/${p}.webp`} alt={tr("{name}, photo {n}", { name, n: String(i + 1) })} loading="lazy" draggable={false} />
        </span>
      ))}
      <em>{photos.map((p, i) => <b key={p} className={i === cur ? "on" : ""} />)}</em>
    </div>
  );
}

export function LevelVisual({ level, free = false }: { level: number; free?: boolean }) {
  const { tr } = useT();
  const l = EARNING_LEVELS[level];
  return l.gift ? <Photos photos={l.gift.photos} name={tr(l.gift.name)} cut={l.gift.cut} /> : <Notes bills={l.notes!} index={level} free={free} />;
}
