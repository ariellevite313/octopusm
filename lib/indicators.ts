/**
 * Indicateurs techniques du graphique du Terminal, calculés sur les bougies (sans dépendance).
 * Chaque fonction renvoie des points { time, value } alignés sur les bougies (les premières bougies sans valeur sont omises).
 */
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type Pt = { time: number; value: number };

export function sma(c: Candle[], n: number, pick: (x: Candle) => number = (x) => x.close): Pt[] {
  const out: Pt[] = [];
  let s = 0;
  for (let i = 0; i < c.length; i++) {
    s += pick(c[i]);
    if (i >= n) s -= pick(c[i - n]);
    if (i >= n - 1) out.push({ time: c[i].time, value: s / n });
  }
  return out;
}

function emaOf(values: number[], n: number): (number | null)[] {
  const k = 2 / (n + 1);
  const out: (number | null)[] = [];
  let prev: number | null = null, sum = 0;
  for (let i = 0; i < values.length; i++) {
    if (prev == null) {
      sum += values[i];
      if (i === n - 1) { prev = sum / n; out.push(prev); } else out.push(null);
    } else { prev = values[i] * k + prev * (1 - k); out.push(prev); }
  }
  return out;
}
const pts = (c: Candle[], v: (number | null)[]): Pt[] => v.flatMap((x, i) => (x == null || !isFinite(x) ? [] : [{ time: c[i].time, value: x }]));

export const ema = (c: Candle[], n: number): Pt[] => pts(c, emaOf(c.map((x) => x.close), n));

/** Bandes de Bollinger (20, 2) : milieu, haut, bas */
export function boll(c: Candle[], n = 20, k = 2) {
  const mid: Pt[] = [], up: Pt[] = [], lo: Pt[] = [];
  for (let i = n - 1; i < c.length; i++) {
    const w = c.slice(i - n + 1, i + 1).map((x) => x.close);
    const m = w.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / n);
    mid.push({ time: c[i].time, value: m }); up.push({ time: c[i].time, value: m + k * sd }); lo.push({ time: c[i].time, value: m - k * sd });
  }
  return { mid, up, lo };
}

/** SAR parabolique (0.02, 0.2) */
export function sar(c: Candle[], step = 0.02, max = 0.2): Pt[] {
  if (c.length < 3) return [];
  const out: Pt[] = [];
  let up = c[1].close >= c[0].close;
  let af = step, ep = up ? c[0].high : c[0].low, s = up ? c[0].low : c[0].high;
  for (let i = 1; i < c.length; i++) {
    s = s + af * (ep - s);
    if (up) {
      s = Math.min(s, c[i - 1].low, i > 1 ? c[i - 2].low : c[i - 1].low);
      if (c[i].low < s) { up = false; s = ep; ep = c[i].low; af = step; }
      else if (c[i].high > ep) { ep = c[i].high; af = Math.min(max, af + step); }
    } else {
      s = Math.max(s, c[i - 1].high, i > 1 ? c[i - 2].high : c[i - 1].high);
      if (c[i].high > s) { up = true; s = ep; ep = c[i].high; af = step; }
      else if (c[i].low < ep) { ep = c[i].low; af = Math.min(max, af + step); }
    }
    out.push({ time: c[i].time, value: s });
  }
  return out;
}

/** MACD (12, 26, 9) : ligne DIF, signal DEA, histogramme */
export function macd(c: Candle[], f = 12, s = 26, sig = 9) {
  const cl = c.map((x) => x.close);
  const a = emaOf(cl, f), b = emaOf(cl, s);
  const dif = cl.map((_, i) => (a[i] != null && b[i] != null ? (a[i] as number) - (b[i] as number) : null));
  const start = dif.findIndex((x) => x != null);
  const dea: (number | null)[] = dif.map(() => null);
  if (start >= 0) {
    const e = emaOf(dif.slice(start).map((x) => x as number), sig);
    e.forEach((v, i) => { dea[start + i] = v; });
  }
  const hist = dif.map((x, i) => (x != null && dea[i] != null ? (x - (dea[i] as number)) * 2 : null));
  return { dif: pts(c, dif), dea: pts(c, dea), hist: pts(c, hist) };
}

/** RSI (14), lissage de Wilder */
export function rsi(c: Candle[], n = 14): Pt[] {
  const out: Pt[] = [];
  let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i].close - c[i - 1].close;
    const up = Math.max(0, d), dn = Math.max(0, -d);
    if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out.push({ time: c[i].time, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) }); } }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out.push({ time: c[i].time, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) }); }
  }
  return out;
}

/** KDJ (9, 3, 3) */
export function kdj(c: Candle[], n = 9) {
  const K: Pt[] = [], D: Pt[] = [], J: Pt[] = [];
  let k = 50, d = 50;
  for (let i = n - 1; i < c.length; i++) {
    const w = c.slice(i - n + 1, i + 1);
    const hi = Math.max(...w.map((x) => x.high)), lo = Math.min(...w.map((x) => x.low));
    const rsv = hi === lo ? 50 : ((c[i].close - lo) / (hi - lo)) * 100;
    k = (2 / 3) * k + rsv / 3; d = (2 / 3) * d + k / 3;
    K.push({ time: c[i].time, value: k }); D.push({ time: c[i].time, value: d }); J.push({ time: c[i].time, value: 3 * k - 2 * d });
  }
  return { K, D, J };
}

/** RSI stochastique (14, 14, 3, 3) : lignes K et D */
export function stochRsi(c: Candle[], n = 14, st = 14, ks = 3, ds = 3) {
  const r = rsi(c, n);
  const raw: Pt[] = [];
  for (let i = st - 1; i < r.length; i++) {
    const w = r.slice(i - st + 1, i + 1).map((x) => x.value);
    const hi = Math.max(...w), lo = Math.min(...w);
    raw.push({ time: r[i].time, value: hi === lo ? 50 : ((r[i].value - lo) / (hi - lo)) * 100 });
  }
  const smooth = (a: Pt[], m: number): Pt[] => a.flatMap((p, i) => (i < m - 1 ? [] : [{ time: p.time, value: a.slice(i - m + 1, i + 1).reduce((s, x) => s + x.value, 0) / m }]));
  const K = smooth(raw, ks);
  return { K, D: smooth(K, ds) };
}

/** BIAS : écart en % entre le prix et sa moyenne sur n bougies (6, 12, 24) */
export function bias(c: Candle[], n: number): Pt[] {
  const m = new Map(sma(c, n).map((p) => [p.time, p.value]));
  return c.flatMap((x) => { const v = m.get(x.time); return v ? [{ time: x.time, value: ((x.close - v) / v) * 100 }] : []; });
}

/** Bougies à la seconde à partir de trades (prix, heure en ms, valeur en $) */
export function candlesFromTrades(trades: { price: number; t: number; usd: number }[], sec: number): Candle[] {
  const by = new Map<number, Candle>();
  for (const tr of [...trades].sort((a, b) => a.t - b.t)) {
    if (!(tr.price > 0)) continue;
    const time = Math.floor(tr.t / 1000 / sec) * sec;
    const c = by.get(time);
    if (!c) by.set(time, { time, open: tr.price, high: tr.price, low: tr.price, close: tr.price, volume: tr.usd || 0 });
    else { c.high = Math.max(c.high, tr.price); c.low = Math.min(c.low, tr.price); c.close = tr.price; c.volume += tr.usd || 0; }
  }
  const list = [...by.values()].sort((a, b) => a.time - b.time);
  // Bougies vides comblées au prix précédent, pour un axe du temps régulier
  const out: Candle[] = [];
  for (const c of list) {
    const prev = out[out.length - 1];
    if (prev) for (let t = prev.time + sec; t < c.time && out.length < 2000; t += sec) out.push({ time: t, open: prev.close, high: prev.close, low: prev.close, close: prev.close, volume: 0 });
    if (prev) c.open = prev.close;
    c.high = Math.max(c.high, c.open); c.low = Math.min(c.low, c.open);
    out.push(c);
  }
  return out.slice(-600);
}
