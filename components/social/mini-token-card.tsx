"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Petite carte d'un token dans un post, comme sur X : logo, nom, puis prix et variation sur 24 h,
 * avec la courbe du jour collée au bord droit (fondue vers la gauche). Un appui ouvre le token dans le Terminal.
 */
import Link from "next/link";

const fmt = (n: number) => (n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 2 : 4 })}` : `$${n.toPrecision(3)}`);

export function MiniTokenCard({ href, logo, name, symbol, price, change, points, live = false }: {
  href: string; logo: string | null; name: string; symbol: string; price: number | null; change: number | null; points: number[]; live?: boolean;
}) {
  const up = (change ?? 0) >= 0;
  const color = up ? "var(--color-up, #22c55e)" : "var(--color-down, #ef4444)";
  // Courbe : 120 × 60, toujours la même hauteur quelle que soit l'amplitude
  let d = "";
  if (points.length >= 2) {
    const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1;
    d = points.map((p, i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * 120).toFixed(1)} ${(54 - ((p - lo) / span) * 48).toFixed(1)}`).join("");
  }
  return (
    <Link href={href} onClick={(e) => e.stopPropagation()} className="relative mt-3 flex items-center gap-3 overflow-hidden rounded-2xl border border-border bg-background p-3 pr-[28%]">
      {logo ? <img src={logo} alt="" className="size-11 shrink-0 rounded-full bg-muted object-cover" />
        : <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-[16px] font-bold">{symbol.slice(0, 1)}</span>}
      <span className="min-w-0">
        <span className="block truncate text-[16px] font-bold leading-tight text-foreground">{name}</span>
        <span className="num mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[14px]">
          {live && <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-up opacity-60" /><span className="relative inline-flex size-1.5 rounded-full bg-up" /></span>}
          <span className="text-muted-foreground">{symbol}</span>
          {price != null && <span className="font-semibold text-foreground">{fmt(price)}</span>}
          {change != null && <span className={`font-semibold ${up ? "text-up" : "text-down"}`}>{up ? "+" : ""}{change.toFixed(2)}%</span>}
        </span>
      </span>
      {d && (
        <svg viewBox="0 0 120 60" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-y-0 right-0 h-full w-[28%]" style={{ maskImage: "linear-gradient(to right, transparent, #000 45%)", WebkitMaskImage: "linear-gradient(to right, transparent, #000 45%)" }}>
          <path d={`${d}L120 60L0 60Z`} fill={color} opacity={0.12} />
          <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
      )}
    </Link>
  );
}
