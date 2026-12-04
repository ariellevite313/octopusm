"use client";
/**
 * Dessin d'une bordure d'avatar gagnée en tradant sur OM (voir lib/trade-borders.ts).
 * L'avatar garde sa taille ; la bordure est un SVG posé autour (avatar = rayon 48 dans un carré de 120).
 * Épiques et légendaires : lueur et rotation lente ; légendaires : reflet qui tourne.
 */
import { useId } from "react";
import { borderOf, type TradeBorder } from "@/lib/trade-borders";

const C = 60;
const pt = (r: number, deg: number) => [C + r * Math.cos((deg * Math.PI) / 180), C + r * Math.sin((deg * Math.PI) / 180)] as const;

/** Anneaux en orbite : derrière l'avatar en entier, et leur moitié avant redessinée par-dessus (effet 3D). */
const ORBITS: [number, number, string][] = [[-25, 1, "5s"], [35, 0.8, "7s"]];
const ORBIT_PATH = "M2 60 a58 22 0 1 0 116 0 a58 22 0 1 0 -116 0";
function Orbits({ g, clip }: { g: string; clip?: string }) {
  return <>{ORBITS.map(([a, o, dur]) => (
    <g key={a} transform={`rotate(${a} 60 60)`} clipPath={clip ? `url(#${clip})` : undefined} opacity={o}>
      <ellipse cx={C} cy={C} rx={58} ry={22} fill="none" stroke={g} strokeWidth={1.6} />
      <circle r={3} fill="#fff"><animateMotion dur={dur} repeatCount="indefinite" path={ORBIT_PATH} /></circle>
    </g>
  ))}</>;
}

function Shape({ b, g }: { b: TradeBorder; g: string }) {
  const [, dark] = b.colors;
  switch (b.style) {
    case "solid": return <circle cx={C} cy={C} r={51.5} fill="none" stroke={g} strokeWidth={3} />;
    case "double": return <><circle cx={C} cy={C} r={50.5} fill="none" stroke={g} strokeWidth={1.6} /><circle cx={C} cy={C} r={55} fill="none" stroke={g} strokeWidth={2.4} /></>;
    case "dash": return <circle cx={C} cy={C} r={52.5} fill="none" stroke={g} strokeWidth={3.5} strokeDasharray="7 4" strokeLinecap="round" />;
    case "dots": return <>{Array.from({ length: 28 }, (_, i) => { const [x, y] = pt(53, i * (360 / 28)); return <circle key={i} cx={x} cy={y} r={i % 2 ? 1.6 : 2.4} fill={g} />; })}<circle cx={C} cy={C} r={50} fill="none" stroke={g} strokeWidth={1} opacity={0.7} /></>;
    case "ticks": return <><circle cx={C} cy={C} r={50.5} fill="none" stroke={g} strokeWidth={1.8} />{Array.from({ length: 36 }, (_, i) => { const a = i * 10, [x1, y1] = pt(52, a), [x2, y2] = pt(i % 3 ? 55.5 : 58, a); return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={g} strokeWidth={i % 3 ? 1.4 : 2.4} strokeLinecap="round" />; })}</>;
    case "gems": return <><circle cx={C} cy={C} r={52} fill="none" stroke={g} strokeWidth={2.6} />{[0, 90, 180, 270, 45, 135, 225, 315].map((a, i) => { const [x, y] = pt(52.5, a - 90), s = i < 4 ? 5 : 3; return <path key={a} d={`M${x} ${y - s}L${x + s * 0.8} ${y}L${x} ${y + s}L${x - s * 0.8} ${y}Z`} fill={g} stroke={dark} strokeWidth={0.6} />; })}</>;
    case "spikes": { const n = 24; const d = Array.from({ length: n * 2 }, (_, i) => { const [x, y] = pt(i % 2 ? 51 : 58.5, (i * 180) / n); return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; }).join("") + "Z"; return <><path d={d} fill={g} opacity={0.95} /><circle cx={C} cy={C} r={50} fill="none" stroke={dark} strokeWidth={1} /></>; }
    case "chain": return <>{Array.from({ length: 18 }, (_, i) => { const a = i * 20, [x, y] = pt(53.5, a); return <ellipse key={i} cx={x} cy={y} rx={4.6} ry={2.6} transform={`rotate(${a + 90} ${x} ${y})`} fill="none" stroke={g} strokeWidth={1.8} />; })}</>;
    case "flame": { const n = 20; const d = Array.from({ length: n }, (_, i) => { const a0 = (i * 360) / n - 90, a1 = a0 + 360 / n, [x0, y0] = pt(50, a0), [xt, yt] = pt(59.5, a0 + 360 / n / 2 + 4), [x1, y1] = pt(50, a1); return `${i ? "L" : "M"}${x0.toFixed(2)} ${y0.toFixed(2)}Q${xt.toFixed(2)} ${yt.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`; }).join("") + "Z"; return <><path d={d} fill={g} /><circle cx={C} cy={C} r={49.6} fill="none" stroke={dark} strokeWidth={1.2} /></>; }
    case "laurel": return <><circle cx={C} cy={C} r={50} fill="none" stroke={g} strokeWidth={1.4} />{Array.from({ length: 13 }, (_, i) => [-1, 1].map((side) => { const a = 90 + side * (14 + i * 11.5), [x, y] = pt(53.5, a), rot = a + (side > 0 ? 90 : -90) + side * 35; return <ellipse key={`${i}${side}`} cx={x} cy={y} rx={5.2} ry={2.2} transform={`rotate(${rot} ${x} ${y})`} fill={g} stroke={dark} strokeWidth={0.5} />; }))}<path d="M60 3.5l1.6 3.4 3.7.4-2.8 2.5.8 3.6L60 11.6l-3.3 1.8.8-3.6-2.8-2.5 3.7-.4z" fill={g} stroke={dark} strokeWidth={0.5} /></>;
    case "crown": return <><circle cx={C} cy={C} r={51.5} fill="none" stroke={g} strokeWidth={3.2} /><circle cx={C} cy={C} r={55.8} fill="none" stroke={g} strokeWidth={1} opacity={0.7} /><path d="M44 10 L48 0 L54 7 L60 -3 L66 7 L72 0 L76 10 Z" fill={g} stroke={dark} strokeWidth={0.8} /><circle cx={60} cy={-3} r={1.8} fill="#fff" /></>;
    case "wave": { const d = Array.from({ length: 145 }, (_, i) => { const a = i * 2.5, r = 53.5 + 2.6 * Math.sin((a * 12 * Math.PI) / 180), [x, y] = pt(r, a); return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; }).join(""); return <><circle cx={C} cy={C} r={50} fill="none" stroke={g} strokeWidth={1} opacity={0.6} /><path d={d} fill="none" stroke={g} strokeWidth={2.6} strokeLinejoin="round" /></>; }
    case "rings3": return <><circle cx={C} cy={C} r={50.3} fill="none" stroke={g} strokeWidth={1.3} /><circle cx={C} cy={C} r={53.5} fill="none" stroke={g} strokeWidth={2} /><circle cx={C} cy={C} r={57} fill="none" stroke={g} strokeWidth={1} opacity={0.8} /></>;
    case "hex": { const d = Array.from({ length: 6 }, (_, i) => { const [x, y] = pt(58.5, i * 60 - 90); return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; }).join("") + "Z"; return <><circle cx={C} cy={C} r={50} fill="none" stroke={g} strokeWidth={1.2} /><path d={d} fill="none" stroke={g} strokeWidth={2.6} strokeLinejoin="round" />{Array.from({ length: 6 }, (_, i) => { const [x, y] = pt(58.5, i * 60 - 90); return <circle key={i} cx={x} cy={y} r={2.4} fill={g} />; })}</>; }
    case "comet": { const [x0, y0] = pt(53, -90), [x1, y1] = pt(53, 200); return <><circle cx={C} cy={C} r={53} fill="none" stroke={g} strokeWidth={1} opacity={0.35} /><path d={`M${x0} ${y0}A53 53 0 1 1 ${x1} ${y1}`} fill="none" stroke={g} strokeWidth={3.6} strokeLinecap="round" /><circle cx={x1} cy={y1} r={4} fill="#fff" /></>; }
    case "sun": return <><circle cx={C} cy={C} r={50.5} fill="none" stroke={g} strokeWidth={2} />{Array.from({ length: 16 }, (_, i) => { const a = i * 22.5, [xa, ya] = pt(51.5, a - 5), [xb, yb] = pt(51.5, a + 5), [xt, yt] = pt(i % 2 ? 56.5 : 59.5, a); return <path key={i} d={`M${xa} ${ya}L${xt} ${yt}L${xb} ${yb}Z`} fill={g} />; })}</>;
    case "bubbles": return <>{Array.from({ length: 20 }, (_, i) => { const a = i * 18, rr = [1.6, 2.8, 2.1, 3.4][i % 4], [x, y] = pt(53.5, a); return <circle key={i} cx={x} cy={y} r={rr} fill="none" stroke={g} strokeWidth={1.3} />; })}</>;
    case "petals": return <><circle cx={C} cy={C} r={50} fill="none" stroke={g} strokeWidth={1.2} />{Array.from({ length: 12 }, (_, i) => { const a = i * 30, [x, y] = pt(54.5, a); return <ellipse key={i} cx={x} cy={y} rx={4.6} ry={2.6} transform={`rotate(${a} ${x} ${y})`} fill={g} opacity={0.9} />; })}</>;
    case "bolt": { const n = 18; const d = Array.from({ length: n * 2 + 1 }, (_, i) => { const [x, y] = pt(i % 2 ? 56.5 : 50.8, (i * 180) / n); return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; }).join(""); return <path d={d} fill="none" stroke={g} strokeWidth={2.2} strokeLinejoin="miter" />; }
    case "scales": return <>{Array.from({ length: 16 }, (_, i) => { const a = i * 22.5, [xa, ya] = pt(50.5, a - 11.25), [xb, yb] = pt(50.5, a + 11.25); return <path key={i} d={`M${xa} ${ya}A10 10 0 0 1 ${xb} ${yb}`} fill="none" stroke={g} strokeWidth={2} />; })}</>;
    case "split": return <>{[0, 90, 180, 270].map((a) => { const [xa, ya] = pt(53, a + 12), [xb, yb] = pt(53, a + 78); return <path key={a} d={`M${xa} ${ya}A53 53 0 0 1 ${xb} ${yb}`} fill="none" stroke={g} strokeWidth={2.8} strokeLinecap="round" />; })}{[0, 90, 180, 270].map((a) => { const [x1, y1] = pt(49.5, a), [x2, y2] = pt(59, a); return <line key={`l${a}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={g} strokeWidth={2.2} strokeLinecap="round" />; })}</>;
    case "orbit": return <><circle cx={C} cy={C} r={51} fill="none" stroke={g} strokeWidth={2} /><Orbits g={g} /></>;
  }
}

/** Avatar avec sa bordure. `id` absent ou inconnu : l'avatar seul. */
export function TradeBorderWrap({ id, size, children, locked = false }: { id: string | null | undefined; size: number; children: React.ReactNode; locked?: boolean }) {
  const b = borderOf(id);
  const uid = useId().replace(/:/g, "");
  if (!b) return <>{children}</>;
  const box = size * 1.25, off = (box - size) / 2;
  const fancy = b.tier === "legendary" || b.tier === "epic";
  const g = `url(#tb${uid})`;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {/* La bordure est dessinée derrière l'avatar : les formes pleines (pointes, flammes) ne le couvrent pas */}
      <svg aria-hidden viewBox="0 0 120 120" width={box} height={box} className="pointer-events-none absolute" style={{ left: -off, top: -off, overflow: "visible", opacity: locked ? 0.35 : 1, filter: fancy && !locked ? `drop-shadow(0 0 ${Math.max(2, size * 0.06)}px ${b.colors[1]})` : undefined }}>
        <defs>
          <linearGradient id={`tb${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={b.colors[0]} /><stop offset="0.5" stopColor={b.colors[1]} /><stop offset="1" stopColor={b.colors[0]} />
            {b.tier === "legendary" && !locked && <animateTransform attributeName="gradientTransform" type="rotate" from="0 0.5 0.5" to="360 0.5 0.5" dur="4s" repeatCount="indefinite" />}
          </linearGradient>
        </defs>
        <g>
          {fancy && !locked && b.style !== "laurel" && b.style !== "crown" && b.style !== "orbit" && <animateTransform attributeName="transform" type="rotate" from="0 60 60" to="360 60 60" dur={b.tier === "legendary" ? "18s" : "28s"} repeatCount="indefinite" />}
          <Shape b={b} g={g} />
        </g>
      </svg>
      <span className="relative z-[1] inline-flex rounded-full">{children}</span>
      {b.style === "orbit" && (
        // Moitié avant des anneaux, devant l'avatar
        <svg aria-hidden viewBox="0 0 120 120" width={box} height={box} className="pointer-events-none absolute z-[2]" style={{ left: -off, top: -off, overflow: "visible", opacity: locked ? 0.35 : 1 }}>
          <defs>
            <linearGradient id={`tbf${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={b.colors[0]} /><stop offset="0.5" stopColor={b.colors[1]} /><stop offset="1" stopColor={b.colors[0]} /></linearGradient>
            <clipPath id={`ofr${uid}`} clipPathUnits="userSpaceOnUse"><rect x={-20} y={60} width={160} height={80} /></clipPath>
          </defs>
          <Orbits g={`url(#tbf${uid})`} clip={`ofr${uid}`} />
        </svg>
      )}
    </span>
  );
}
