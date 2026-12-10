/** Bougies GeckoTerminal via le relais du site, avec cache navigateur (affichage immédiat au retour sur un token). */
export type Ohlc = { time: number; open: number; high: number; low: number; close: number; volume: number };

const UNIT: Record<string, number> = { minute: 60, hour: 3600, day: 86400 };
const mem = new Map<string, { at: number; list: Ohlc[] }>();
const inflight = new Map<string, Promise<Ohlc[]>>();
const FRESH = 15_000;

/** Intervalles sans échange : bougie plate au dernier prix, jusqu'à la bougie en cours. */
export function fillGaps(list: Ohlc[], step: number, now = Date.now() / 1000, max = 1000): Ohlc[] {
  if (!list.length || !(step > 0)) return list;
  const out: Ohlc[] = [];
  for (const c of list) {
    const prev = out[out.length - 1];
    if (prev) for (let t = prev.time + step; t < c.time && out.length < max * 2; t += step) out.push({ time: t, open: prev.close, high: prev.close, low: prev.close, close: prev.close, volume: 0 });
    out.push(c);
  }
  const cur = Math.floor(now / step) * step;
  let last = out[out.length - 1];
  for (let t = last.time + step; t <= cur && out.length < max * 2; t += step) { out.push({ time: t, open: last.close, high: last.close, low: last.close, close: last.close, volume: 0 }); last = out[out.length - 1]; }
  return out.slice(-max);
}

function parse(j: unknown): Ohlc[] {
  const raw = (j as { data?: { attributes?: { ohlcv_list?: number[][] } } })?.data?.attributes?.ohlcv_list ?? [];
  const list = raw.map((c) => ({ time: c[0], open: c[1], high: c[2], low: c[3], close: c[4], volume: c[5] ?? 0 })).filter((b) => b.close > 0);
  list.sort((a, b) => a.time - b.time);
  return list.filter((b, i) => i === 0 || b.time !== list[i - 1].time);
}

/** Dernière version connue, même ancienne (pour dessiner tout de suite). */
export function cachedOhlcv(net: string, pool: string, unit: string, agg: number, limit: number): Ohlc[] | null {
  const key = `${net}/${pool}/${unit}/${agg}/${limit}`;
  const m = mem.get(key);
  if (m) return fillGaps(m.list, (UNIT[unit] ?? 60) * agg, undefined, Math.max(limit, 60));
  try {
    const s = sessionStorage.getItem(`ohlcv:${key}`);
    if (s) { const v = JSON.parse(s) as { at: number; list: Ohlc[] }; mem.set(key, v); return fillGaps(v.list, (UNIT[unit] ?? 60) * agg, undefined, Math.max(limit, 60)); }
  } catch { /* stockage indisponible */ }
  return null;
}

export async function fetchOhlcv(net: string, pool: string, unit: string, agg: number, limit: number, fresh = false): Promise<Ohlc[]> {
  const key = `${net}/${pool}/${unit}/${agg}/${limit}`;
  const step = (UNIT[unit] ?? 60) * agg;
  const m = mem.get(key);
  if (m && !fresh && Date.now() - m.at < FRESH) return fillGaps(m.list, step, undefined, Math.max(limit, 60));
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      const qs = `aggregate=${agg}&limit=${limit}&currency=usd`;
      let list: Ohlc[] = [];
      try {
        const r = await fetch(`/api/gt/networks/${net}/pools/${pool}/ohlcv/${unit}?${qs}`);
        if (r.ok) list = parse(await r.json());
      } catch { /* relais indisponible */ }
      // Plan B : le navigateur demande directement à GeckoTerminal (sa propre limite d'appels)
      if (!list.length) {
        try {
          const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/${unit}?${qs}`, { headers: { accept: "application/json" } });
          if (r.ok) list = parse(await r.json());
        } catch { /* bloqué ou hors ligne */ }
      }
      if (list.length) {
        const v = { at: Date.now(), list };
        mem.set(key, v);
        try { sessionStorage.setItem(`ohlcv:${key}`, JSON.stringify(v)); } catch { /* plein ou indisponible */ }
      }
      return list.length ? list : (m?.list ?? []);
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return fillGaps(await p, step, undefined, Math.max(limit, 60));
}
