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
    case "orbit": return <><circle cx={C} cy={C} r={51} fill="none" stroke={g} strokeWidth={2} /><ellipse cx={C} cy={C} rx={58} ry={22} fill="none" stroke={g} strokeWidth={1.4} transform="rotate(-25 60 60)" /><ellipse cx={C} cy={C} rx={58} ry={22} fill="none" stroke={g} strokeWidth={1.4} transform="rotate(35 60 60)" opacity={0.8} />{(() => { const [x, y] = pt(56, -40); return <circle cx={x} cy={y} r={3} fill="#fff" />; })()}</>;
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
          {fancy && !locked && b.style !== "laurel" && b.style !== "crown" && <animateTransform attributeName="transform" type="rotate" from="0 60 60" to="360 60 60" dur={b.tier === "legendary" ? "18s" : "28s"} repeatCount="indefinite" />}
          <Shape b={b} g={g} />
        </g>
      </svg>
      <span className="relative z-[1] inline-flex rounded-full">{children}</span>
    </span>
  );
}
