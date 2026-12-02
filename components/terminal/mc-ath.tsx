"use client";
/**
 * Plus haut historique (ATH) d'un token et variation depuis son lancement, à partir des bougies journalières
 * GeckoTerminal (prix). Le parent convertit en capitalisation avec capitalisation / prix.
 */
import { useEffect, useState } from "react";

export type Ath = { athPrice: number; launchPrice: number };
const cache = new Map<string, { at: number; v: Ath | null }>();

export function useAth(pool: string | null | undefined, network: string | undefined): Ath | null {
  const [v, setV] = useState<Ath | null>(null);
  useEffect(() => {
    setV(null);
    if (!pool || !network) return;
    const key = `${network}:${pool}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 5 * 60_000) { setV(hit.v); return; }
    let off = false;
    fetch(`https://api.geckoterminal.com/api/v2/networks/${network}/pools/${pool}/ohlcv/day?aggregate=1&limit=1000&currency=usd`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: { attributes?: { ohlcv_list?: number[][] } } } | null) => {
        const list = (j?.data?.attributes?.ohlcv_list ?? []).filter((c) => c[4] > 0).sort((a, b) => a[0] - b[0]);
        const r = list.length ? { athPrice: Math.max(...list.map((c) => c[2])), launchPrice: list[0][1] } : null;
        cache.set(key, { at: Date.now(), v: r });
        if (!off) setV(r);
      })
      .catch(() => {});
    return () => { off = true; };
  }, [pool, network]);
  return v;
}

/** Barre de progression vers l'ATH (0 à 100 %) */
export function AthBar({ pct }: { pct: number }) {
  const w = Math.max(2, Math.min(100, pct));
  return (
    <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className="block h-full rounded-full bg-up transition-[width] duration-500" style={{ width: `${w}%` }} />
    </span>
  );
}
