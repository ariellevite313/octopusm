"use client";

/**
 * Fiche d'un token dans la recherche, comme sur X : logo, nom, symbole et capitalisation, prix en grand et sa variation,
 * graphique qu'on parcourt du doigt (le prix et la date suivent le doigt), périodes 1 jour / 1 sem. / 1 mois / 1 an / Tout,
 * puis les posts qui parlent du token. En bas : Acheter et Vendre, qui ouvrent l'échange dans le Terminal.
 */
import { thumb } from "@/lib/thumb";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, Share } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";

export type SearchToken = { id: string; name: string; ticker: string; logo: string | null; chain: string; mint?: string | null; pool?: string | null; market_cap_usd: number | null; price_usd: number | null; change24h?: number | null; href: string; om?: boolean };
type Post = { id: string; body: string; image: string | null; created_at: string; author: string; author_name: string | null; author_avatar: string | null };
type Range = "1d" | "1w" | "1m" | "1y" | "all";

/** Réseaux GeckoTerminal (même table que lib/terminal) */
const GT: Record<string, string> = { solana: "solana", base: "base", bnb: "bsc", hyperliquid: "hyperevm", ethereum: "eth", arbitrum: "arbitrum", polygon: "polygon_pos", avalanche: "avax", ink: "ink", elysium: "elysium", robinhood: "robinhood" };
const RANGES: { k: Range; label: string; tf: string; agg: number; limit: number }[] = [
  { k: "1d", label: "1 day", tf: "minute", agg: 15, limit: 96 },
  { k: "1w", label: "1 wk.", tf: "hour", agg: 4, limit: 42 },
  { k: "1m", label: "1 mo.", tf: "hour", agg: 12, limit: 62 },
  { k: "1y", label: "1 yr", tf: "day", agg: 1, limit: 365 },
  { k: "all", label: "All", tf: "day", agg: 1, limit: 1000 },
];
const usd = (n: number | null | undefined) => (n == null ? "-" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const price = (n: number | null | undefined) => (n == null ? "-" : n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${n.toPrecision(3)}`);
const ago = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };

export function TokenSearchPanel({ token: t, onBack, onDone }: { token: SearchToken; onBack: () => void; onDone: () => void }) {
  const { tr, lang } = useT();
  const [range, setRange] = useState<Range>("1d");
  const [pool, setPool] = useState<string | null>(t.pool ?? null);
  const [pts, setPts] = useState<[number, number][] | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const net = GT[t.chain];

  // Pool du token (pour le graphique) si la recherche ne l'a pas donnée
  useEffect(() => {
    if (pool || !t.mint || !net) return;
    fetch(`/api/terminal/pool?chain=${t.chain}&mint=${t.mint}`).then((r) => r.json()).then((j) => setPool(j.pool ?? null)).catch(() => {});
  }, [pool, t.mint, t.chain, net]);

  useEffect(() => {
    if (!pool || !net) return;
    const r = RANGES.find((x) => x.k === range)!;
    let off = false;
    setPts(null); setHover(null);
    fetch(`/api/gt/networks/${net}/pools/${pool}/ohlcv/${r.tf}?aggregate=${r.agg}&limit=${r.limit}&currency=usd`).then((x) => x.json()).then((j) => {
      const list = (j?.data?.attributes?.ohlcv_list ?? []) as [number, number, number, number, number][];
      if (!off) setPts(list.slice().reverse().map((k) => [k[0] * 1000, Number(k[4])] as [number, number]).filter((p) => p[1] > 0));
    }).catch(() => { if (!off) setPts([]); });
    return () => { off = true; };
  }, [pool, net, range]);

  useEffect(() => {
    let off = false;
    fetch(`/api/search?q=${encodeURIComponent(`$${t.ticker}`)}&type=posts`).then((r) => r.json()).then((j) => { if (!off) setPosts(j.posts ?? []); }).catch(() => { if (!off) setPosts([]); });
    return () => { off = true; };
  }, [t.ticker]);

  // Prix affiché : celui sous le doigt, sinon le dernier ; variation par rapport au début de la période
  const W = 400, H = 170;
  const geo = useMemo(() => {
    if (!pts || pts.length < 2) return null;
    const ys = pts.map((p) => p[1]), min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
    const xy = pts.map((p, i) => [(i / (pts.length - 1)) * W, 6 + (1 - (p[1] - min) / span) * (H - 12)] as const);
    const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    return { xy, line };
  }, [pts]);
  const first = pts?.[0]?.[1] ?? null;
  const cur = hover != null && pts ? pts[hover][1] : pts?.length ? pts[pts.length - 1][1] : t.price_usd;
  const diff = first != null && cur != null ? cur - first : null;
  const pct = diff != null && first ? (diff / first) * 100 : range === "1d" ? t.change24h ?? null : null;
  const up = (pct ?? 0) >= 0;
  const color = up ? "var(--up, #16c784)" : "var(--down, #ea3943)";

  function scrub(clientX: number) {
    const el = svg.current;
    if (!el || !pts?.length) return;
    const b = el.getBoundingClientRect();
    const i = Math.round(Math.min(1, Math.max(0, (clientX - b.left) / b.width)) * (pts.length - 1));
    setHover(i);
  }
  const term = (side: "buy" | "sell") => `/terminal?${t.chain !== "solana" ? `chain=${t.chain}&` : ""}mint=${t.mint}&${side}=1`;
  const share = () => {
    const url = `${location.origin}/terminal?${t.chain !== "solana" ? `chain=${t.chain}&` : ""}mint=${t.mint}`;
    if (navigator.share) void navigator.share({ url, title: `$${t.ticker}` }).catch(() => {});
    else void navigator.clipboard?.writeText(url).then(() => toast.success(tr("Link copied")));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto pb-28">
        <div className="flex items-center gap-3 px-4 pt-3">
          <button onClick={onBack} aria-label={tr("Back")} className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {t.logo ? <img src={t.logo} alt="" className="size-10 shrink-0 rounded-full bg-muted object-cover" /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">{t.ticker.slice(0, 3)}</span>}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-bold">{t.name}</p>
            <p className="truncate text-[13px] text-muted-foreground">{t.ticker.toUpperCase()} · {usd(t.market_cap_usd)} {tr("market cap")}</p>
          </div>
          <button onClick={share} aria-label={tr("Share")} className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-muted"><Share className="size-[18px]" /></button>
        </div>

        <div className="px-4 pt-3">
          <p className="num text-[34px] font-extrabold leading-none tracking-tight">{price(cur)}</p>
          {pct != null && (
            <p className={`num mt-1.5 flex items-center gap-1 text-[14px] font-semibold ${up ? "text-up" : "text-down"}`}>
              {up ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
              {diff != null && `${price(Math.abs(diff))} `}({up ? "+" : ""}{pct.toFixed(2)}%)
            </p>
          )}
        </div>

        {/* Graphique : glisser le doigt dessus montre le prix et la date de chaque moment */}
        <div className="relative mt-3">
          {geo ? (
            <svg
              ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[190px] w-full touch-none select-none"
              onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); scrub(e.clientX); }}
              onPointerMove={(e) => (e.buttons || e.pointerType === "mouse") && scrub(e.clientX)}
              onPointerUp={() => setHover(null)} onPointerLeave={() => setHover(null)} onPointerCancel={() => setHover(null)}
            >
              <defs><linearGradient id="tsp-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
              <path d={`${geo.line} L${W},${H} L0,${H} Z`} fill="url(#tsp-fill)" />
              <path d={geo.line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              {hover != null && (
                <>
                  <line x1={geo.xy[hover][0]} x2={geo.xy[hover][0]} y1="0" y2={H} stroke="currentColor" strokeOpacity=".35" vectorEffect="non-scaling-stroke" />
                  <circle cx={geo.xy[hover][0]} cy={geo.xy[hover][1]} r="4" fill={color} vectorEffect="non-scaling-stroke" />
                </>
              )}
            </svg>
          ) : (
            <div className="flex h-[190px] items-center justify-center text-sm text-muted-foreground">{pts === null && (pool || !net) ? <span className="size-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" /> : tr("No chart for this token yet.")}</div>
          )}
          {/* Sous le graphique : la date sous le doigt, sinon les périodes */}
          <div className="mt-2 flex h-9 items-center justify-center px-4">
            {hover != null && pts ? (
              <p className="num text-[13px] text-muted-foreground">{new Date(pts[hover][0]).toLocaleString(lang || undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
            ) : (
              <div className="flex w-full justify-between">
                {RANGES.map((r) => (
                  <button key={r.k} onClick={() => setRange(r.k)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${range === r.k ? "bg-foreground text-background" : "text-muted-foreground"}`}>{tr(r.label)}</button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Posts qui parlent du token */}
        <div className="mt-3 border-t border-border">
          <p className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">{tr("Posts about")} ${t.ticker.toUpperCase()}</p>
          {posts === null ? (
            <div className="space-y-3 p-4">{[0, 1].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-muted/60" />)}</div>
          ) : posts.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{tr("No posts yet.")}</p>
          ) : posts.map((p) => {
            const name = p.author_name ?? shortAddress(p.author);
            return (
              <Link key={p.id} href={`/post/${p.id}`} onClick={onDone} className="flex gap-3 border-b border-border px-4 py-3 hover:bg-muted/50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.author_avatar ? <img src={thumb(p.author_avatar, 36)} alt="" className="size-9 shrink-0 rounded-full object-cover" /> : <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">{name[0]?.toUpperCase()}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{name} <span className="font-normal text-muted-foreground">· {ago(p.created_at)}</span></span>
                  <span className="line-clamp-3 text-[14px] leading-snug">{p.body}</span>
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image && <img src={p.image} alt="" className="size-14 shrink-0 rounded-xl object-cover" />}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Acheter / Vendre : ouvre directement l'échange dans le Terminal */}
      {t.mint && (
        <div className="absolute inset-x-0 bottom-0 grid grid-cols-2 gap-2 border-t border-border bg-background/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <Link href={term("buy")} onClick={onDone} className="flex h-12 items-center justify-center rounded-full bg-up text-[16px] font-bold text-white">{tr("Buy")}</Link>
          <Link href={term("sell")} onClick={onDone} className="flex h-12 items-center justify-center rounded-full bg-down text-[16px] font-bold text-white">{tr("Sell")}</Link>
        </div>
      )}
    </div>
  );
}
