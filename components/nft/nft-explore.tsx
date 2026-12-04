"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Vitrine du marché NFT (haut de « À vendre »), comme dans la maquette :
 *  - bandeau qui défile tout seul (collections à la une), avec barres de progression ;
 *  - collections en tendance (prix plancher, variation, petite courbe) ;
 *  - ventes en direct ;
 *  - plus fortes hausses du jour.
 * Données réelles d'OM dès qu'une collection a des NFT en vente ou des ventes ; sinon la démo Omero (marquée « Demo »).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n";

type Col = { id: string; name: string; image: string | null; floor: number | null; listed: number; vol24: number; volAll: number; change24h: number | null; spark: number[] };
type Sale = { mint: string; name: string; image: string | null; price: number; currency: string; buyer: string; time: number };
const BGS = ["#F7A866", "#93C5FD", "#FCD34D", "#C4B5FD", "#86EFAC", "#FCA5A5"];
const DEMO_IMG = "/nft/omero-demo.png";
const DEMO_COLS: Col[] = [
  { id: "demo-1", name: "Omero Inu", image: null, floor: 1, listed: 214, vol24: 42, volAll: 1200, change24h: 12.4, spark: [0.9, 0.92, 0.95, 0.93, 0.97, 1, 0.98, 1.02, 1] },
  { id: "demo-2", name: "Omero Genesis", image: null, floor: 2.4, listed: 88, vol24: 31, volAll: 640, change24h: 8.1, spark: [2, 2.1, 2.05, 2.2, 2.3, 2.25, 2.4] },
  { id: "demo-3", name: "Omero Pixels", image: null, floor: 0.45, listed: 302, vol24: 18, volAll: 210, change24h: -4.2, spark: [0.5, 0.49, 0.48, 0.47, 0.46, 0.47, 0.45] },
  { id: "demo-4", name: "Omero Army", image: null, floor: 0.8, listed: 140, vol24: 12, volAll: 160, change24h: 21.5, spark: [0.6, 0.62, 0.65, 0.7, 0.72, 0.78, 0.8] },
];
const DEMO_SALES: Sale[] = [
  { mint: "d1", name: "Omero #412", image: null, price: 1, currency: "SOL", buyer: "7xKp…3fQa", time: 0 },
  { mint: "d2", name: "Omero #7731", image: null, price: 1.02, currency: "SOL", buyer: "Gh2w…9LmT", time: 0 },
  { mint: "d3", name: "Omero #95", image: null, price: 1.1, currency: "SOL", buyer: "4tYb…Qe8s", time: 0 },
];
const sol = (n: number | null) => (n == null ? "-" : `${n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toFixed(3)} SOL`);
const ago = (t: number) => { if (!t) return "1m"; const d = Date.now() / 1000 - t; return d < 3600 ? `${Math.max(1, Math.floor(d / 60))}m` : d < 86400 ? `${Math.floor(d / 3600)}h` : `${Math.floor(d / 86400)}d`; };
const short = (w: string) => (w.includes("…") ? w : `${w.slice(0, 4)}…${w.slice(-4)}`);

/** Image d'une collection : sa vraie image, sinon Omero sur une couleur */
function Art({ c, i, h }: { c: { image: string | null }; i: number; h: number }) {
  return c.image
    ? <img src={c.image} alt="" className="size-full object-cover" />
    : <span className="flex size-full items-end justify-center" style={{ background: BGS[i % BGS.length] }}><img src={DEMO_IMG} alt="" style={{ height: h }} className="w-auto" /></span>;
}
/** Lien vers la collection (démo : montre la collection démo plus bas) */
function Wrap({ c, demo, onDemo, className, style, children }: { c: Col; demo: boolean; onDemo?: () => void; className: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return demo
    ? <button onClick={onDemo} className={`${className} text-left`} style={style}>{children}</button>
    : <Link href={`/nft/c/${c.id}`} className={className} style={style}>{children}</Link>;
}
function Title({ t, s, right }: { t: string; s: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between px-0.5 pb-2.5 pt-7">
      <div><p className="text-[20px] font-extrabold tracking-tight">{t}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{s}</p></div>{right}
    </div>
  );
}

function Spark({ pts, up }: { pts: number[]; up: boolean }) {
  if (pts.length < 2) return null;
  const lo = Math.min(...pts), hi = Math.max(...pts), sp = hi - lo || 1;
  const p = pts.map((v, i) => `${((i / (pts.length - 1)) * 76).toFixed(1)},${(26 - ((v - lo) / sp) * 22).toFixed(1)}`).join(" ");
  return <svg width="64" height="30" viewBox="0 0 76 30" aria-hidden className="shrink-0"><polyline points={p} fill="none" stroke={up ? "#4ADE80" : "#F87171"} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export function NftExplore({ onDemo }: { onDemo?: () => void }) {
  const { tr } = useT();
  const [data, setData] = useState<{ collections: Col[]; sales: Sale[] } | null>(null);
  const [slide, setSlide] = useState(0);
  useEffect(() => { fetch("/api/nft/explore").then((r) => (r.ok ? r.json() : null)).then((j) => setData(j ?? { collections: [], sales: [] })).catch(() => setData({ collections: [], sales: [] })); }, []);
  const demo = !data || data.collections.length === 0;
  const cols = demo ? DEMO_COLS : data!.collections;
  const sales = demo || !data!.sales.length ? DEMO_SALES : data!.sales;
  const hero = cols.slice(0, 3);
  // Le bandeau avance tout seul toutes les 5 secondes
  useEffect(() => { if (hero.length < 2) return; const t = setInterval(() => setSlide((s) => (s + 1) % hero.length), 5000); return () => clearInterval(t); }, [hero.length]);
  const movers = [...cols].filter((c) => c.change24h != null).sort((a, b) => Math.abs(b.change24h!) - Math.abs(a.change24h!)).slice(0, 6);
  const w = { demo, onDemo };

  return (
    <div className="mb-2">
      {/* Bandeau qui défile */}
      <div className="relative h-[350px] overflow-hidden rounded-[22px] bg-muted sm:h-[380px]">
        <div className="flex h-full transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: `${hero.length * 100}%`, transform: `translateX(-${(slide * 100) / hero.length}%)` }}>
          {hero.map((h, i) => (
            <Wrap key={h.id} c={h} {...w} className="relative h-full shrink-0 overflow-hidden" style={{ width: `${100 / hero.length}%` }}>
              <span className="absolute inset-0" style={{ background: h.image ? undefined : BGS[i % BGS.length] }}>
                {h.image ? <img src={h.image} alt="" className="size-full object-cover" /> : (
                  <>
                    <span className="absolute inset-0" style={{ backgroundImage: "radial-gradient(circle at 20% 20%,rgba(255,255,255,0.35),transparent 45%)" }} />
                    <img src={DEMO_IMG} alt="" className="nft-float absolute right-5 top-6 h-[210px] w-auto" />
                  </>
                )}
              </span>
              <span className="absolute inset-0" style={{ background: "linear-gradient(180deg,transparent 35%,rgba(10,10,11,0.92) 82%)" }} />
              {demo && <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">Demo</span>}
              <span className="absolute inset-x-4 bottom-4 flex flex-col gap-2.5 text-white">
                <span className="text-[24px] font-extrabold leading-tight tracking-tight">{h.name}</span>
                <span className="grid grid-cols-3 rounded-[14px] border border-white/15 bg-white/10 px-3 py-2.5 backdrop-blur-md">
                  <span><span className="num block text-[10px] text-white/60">{tr("FLOOR")}</span><span className="num mt-1 block text-[13px] font-bold">{sol(h.floor)}</span></span>
                  <span className="border-l border-white/15 pl-2.5"><span className="num block text-[10px] text-white/60">{tr("LISTED")}</span><span className="num mt-1 block text-[13px] font-bold">{h.listed.toLocaleString()}</span></span>
                  <span className="border-l border-white/15 pl-2.5"><span className="num block text-[10px] text-white/60">{tr("VOLUME")}</span><span className="num mt-1 block text-[13px] font-bold">{sol(h.volAll)}</span></span>
                </span>
              </span>
            </Wrap>
          ))}
        </div>
      </div>
      {hero.length > 1 && (
        <div className="mt-3 flex gap-1.5">
          {hero.map((h, i) => (
            <button key={h.id} onClick={() => setSlide(i)} aria-label={`${i + 1}`} className="h-3.5 flex-1 py-[5px]">
              <span className="block h-1 overflow-hidden rounded-full bg-muted">
                <span key={`${i}-${slide}`} className={`block h-1 rounded-full bg-foreground ${i === slide ? "nft-bar" : ""}`} style={{ width: i < slide ? "100%" : i === slide ? undefined : "0%" }} />
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Collections en tendance */}
      <Title t={tr("Trending collections")} s={tr("Collections with momentum today")} />
      <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {cols.map((c, i) => {
          const up = (c.change24h ?? 0) >= 0;
          return (
            <Wrap key={c.id} c={c} {...w} className="flex w-[250px] shrink-0 items-center gap-3 rounded-2xl border border-border bg-card p-3">
              <span className="size-12 shrink-0 overflow-hidden rounded-xl"><Art c={c} i={i} h={42} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold">{c.name}</span>
                <span className="num mt-0.5 block text-[12px] text-muted-foreground">{sol(c.floor)} {c.change24h != null && <span className={up ? "text-up" : "text-down"}>{up ? "+" : ""}{c.change24h.toFixed(1)}%</span>}</span>
              </span>
              <Spark pts={c.spark} up={up} />
            </Wrap>
          );
        })}
      </div>

      {/* Ventes en direct */}
      <Title t={tr("Live sales")} s={tr("What people buy right now")} right={<span className="flex items-center gap-1.5 text-[12px] font-bold text-up"><span className="size-2 animate-pulse rounded-full bg-up" />LIVE</span>} />
      <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {sales.map((s, i) => (
          <Link key={s.mint + i} href={demo || s.mint.length < 32 ? "#" : `/nft/${s.mint}`} onClick={(e) => { if (demo || s.mint.length < 32) { e.preventDefault(); onDemo?.(); } }} className="flex w-[230px] shrink-0 flex-col gap-2.5 rounded-2xl border border-border bg-card p-3">
            <span className="flex items-center gap-2.5">
              <span className="size-[34px] shrink-0 rounded-full" style={{ background: BGS[(i + 2) % BGS.length] }} />
              <span className="min-w-0"><span className="num block text-[13px] font-bold">{short(s.buyer)}</span><span className="block text-[12px] text-muted-foreground">{ago(s.time)}</span></span>
            </span>
            <span className="flex items-center gap-2.5">
              <span className="size-10 shrink-0 overflow-hidden rounded-[10px]"><Art c={s} i={i} h={34} /></span>
              <span className="text-[13px] text-muted-foreground">{tr("Bought")} <b className="text-foreground">{s.name}</b> {tr("for")} <b className="num text-foreground">{s.currency === "SOL" ? sol(s.price) : `${s.price} ${s.currency}`}</b></span>
            </span>
          </Link>
        ))}
      </div>

      {/* Plus fortes hausses */}
      {movers.length > 0 && (
        <>
          <Title t={tr("Top movers today")} s={tr("Biggest floor change in the past day")} />
          <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {movers.map((c, i) => {
              const up = (c.change24h ?? 0) >= 0;
              return (
                <Wrap key={c.id} c={c} {...w} className="relative h-[250px] w-[220px] shrink-0 overflow-hidden rounded-[18px] text-white">
                  <span className="absolute inset-0"><Art c={c} i={i + 1} h={200} /></span>
                  <span className="absolute inset-0" style={{ background: "linear-gradient(180deg,transparent 45%,rgba(10,10,11,0.9))" }} />
                  <span className="absolute left-2.5 top-2.5 rounded-2xl bg-white/85 px-3 py-1.5 text-black backdrop-blur"><span className={`num block text-[14px] font-bold ${up ? "text-[#15803d]" : "text-[#b91c1c]"}`}>{up ? "+" : ""}{c.change24h!.toFixed(1)}%</span><span className="block text-[10px] font-semibold opacity-70">24h</span></span>
                  <span className="absolute bottom-3.5 left-3.5 right-14"><span className="block truncate text-[19px] font-extrabold tracking-tight">{c.name}</span><span className="num mt-0.5 block text-[12px] opacity-85">{tr("Floor")} {sol(c.floor)}</span></span>
                  <span className="absolute bottom-2.5 right-2.5 flex size-[42px] items-center justify-center rounded-full bg-white text-black"><ChevronRight className="size-4" /></span>
                </Wrap>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
