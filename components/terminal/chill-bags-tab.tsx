"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Onglet « Chill bags » sous le graphique : les posts Chill bag du token, avec la capitalisation au moment du post
 * (prix de la bougie de l'heure du post × capitalisation / prix) et la variation depuis.
 */
import { thumb } from "@/lib/thumb";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";

type Post = { id: string; wallet: string; name: string; avatar: string; body: string; time: number };
const fmtMc = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`);
const ago = (s: number) => { const d = Date.now() / 1000 - s; return d < 3600 ? `${Math.max(1, Math.floor(d / 60))}m` : d < 86400 ? `${Math.floor(d / 3600)}h` : d < 86400 * 30 ? `${Math.floor(d / 86400)}d` : `${Math.floor(d / 86400 / 30)}mo`; };

/** Prix de clôture à chaque heure (1 000 heures) puis à chaque jour pour les posts plus anciens */
async function closes(net: string, pool: string): Promise<[number, number][]> {
  const get = (u: string, agg: number) => fetch(`/api/gt/networks/${net}/pools/${pool}/ohlcv/${u}?aggregate=${agg}&limit=1000&currency=usd`).then((r) => (r.ok ? r.json() : null)).then((j) => ((j?.data?.attributes?.ohlcv_list ?? []) as number[][]).map((c) => [c[0], c[4]] as [number, number])).catch(() => [] as [number, number][]);
  const [h, d] = await Promise.all([get("hour", 1), get("day", 1)]);
  return [...d, ...h].sort((a, b) => a[0] - b[0]);
}

export function ChillBagsTab({ mint, pool, network, mcapPerPrice, mcNow }: { mint: string; pool?: string | null; network: string; mcapPerPrice: number | null; mcNow: number | null }) {
  const { tr } = useT();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [px, setPx] = useState<[number, number][]>([]);
  useEffect(() => {
    let off = false;
    setPosts(null);
    fetch(`/api/feed/chill-bags?mint=${mint}`).then((r) => r.json()).then((j) => { if (!off) setPosts(j.posts ?? []); }).catch(() => { if (!off) setPosts([]); });
    if (pool) closes(network, pool).then((c) => { if (!off) setPx(c); });
    return () => { off = true; };
  }, [mint, pool, network]);

  const mcAt = (t: number) => {
    if (!mcapPerPrice || !px.length || t < px[0][0]) return null;
    let lo = 0, hi = px.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (px[m][0] <= t) lo = m; else hi = m - 1; }
    return px[lo][1] * mcapPerPrice;
  };

  if (!posts) return <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>;
  if (!posts.length) return <p className="py-10 text-center text-sm text-muted-foreground">{tr("No Chill bag on this token yet")}</p>;
  return (
    <div className="divide-y divide-border">
      {posts.map((p) => {
        const then = mcAt(p.time);
        const chg = then && mcNow ? ((mcNow - then) / then) * 100 : null;
        return (
          <Link key={p.id} href={`/post/${p.id}`} className="flex gap-3 py-4">
            <img src={thumb(p.avatar, 40)} alt="" className="size-10 shrink-0 rounded-full object-cover" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[14px]"><span className="truncate font-bold">{p.name}</span><span className="shrink-0 text-muted-foreground">{ago(p.time)}</span></p>
              {p.body && <p className="mt-0.5 line-clamp-3 text-[14px] text-foreground/90">{p.body}</p>}
              {then != null && (
                <p className="num mt-1.5 text-[12px] text-muted-foreground">
                  {tr("Chill bag at {mc} MC").replace("{mc}", fmtMc(then))}
                  {chg != null && <span className={`ml-2 font-bold ${chg >= 0 ? "text-up" : "text-down"}`}>{chg >= 0 ? "+" : ""}{chg.toFixed(1)}%</span>}
                </p>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
