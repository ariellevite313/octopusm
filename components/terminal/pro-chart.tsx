"use client";

/**
 * Graphique « pro » du Terminal sur ordinateur : bougies avec axes, volume, moyennes mobiles et outils de dessin
 * (ligne horizontale, tendance, retracement de Fibonacci). Un clic sur un niveau Fibonacci ou une ligne horizontale
 * envoie le prix au parent (onLevel) pour préparer un ordre limite. Les tracés sont gardés par token dans le navigateur.
 * Données GeckoTerminal (OHLCV), même source que le graphique mobile.
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CandlePulse, useCandlePulse } from "./chart-shake";
import { ArrowUpRight, Brush, Eye, EyeOff, Highlighter, Maximize2, Minimize2, MousePointer2, Minus, Pencil, Square, TrendingUp, Trash2, Undo2, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { LiveTrades } from "./live-trades";
import { fetchOhlcv } from "@/lib/ohlcv-client";
import { loadKols } from "@/lib/kols-client";
import type { TerminalChain } from "@/lib/terminal";
import { Mirage } from "@/components/shared/mirage";
import dynamic from "next/dynamic";
const TradeReplay = dynamic(() => import("@/components/replay/trade-replay").then((m) => m.TradeReplay), { ssr: false });
import { bias, boll, candlesFromTrades, ema, kdj, macd, rsi, sar, sma as smaPts, stochRsi } from "@/lib/indicators";

export type ProTf = "1s" | "30s" | "1m" | "5m" | "15m" | "1H" | "4H" | "1D";
export const PRO_TFS: ProTf[] = ["1s", "30s", "1m", "5m", "15m", "1H", "4H", "1D"];
/** Intervalles montrés directement sur mobile, les autres sont dans « Plus » */
const MAIN_TFS: ProTf[] = ["1s", "30s", "1m", "1H"];
const TF: Record<Exclude<ProTf, "1s" | "30s">, [string, number]> = { "1m": ["minute", 1], "5m": ["minute", 5], "15m": ["minute", 15], "1H": ["hour", 1], "4H": ["hour", 4], "1D": ["day", 1] };
const SEC: Partial<Record<ProTf, number>> = { "1s": 1, "30s": 30 };

type Overlay = "MA" | "EMA" | "BOLL" | "SAR";
type Sub = "VOL" | "MACD" | "KDJ" | "RSI" | "StochRSI" | "BIAS";
const OVERLAYS: Overlay[] = ["MA", "EMA", "BOLL", "SAR"];
const SUBS: Sub[] = ["VOL", "MACD", "KDJ", "RSI", "StochRSI", "BIAS"];
/** Rôle de chaque indicateur (appui long sur son bouton) */
const IND_HELP: Record<Overlay | Sub, [string, string]> = {"MA": ["Moving average", "Average closing price over the last candles. Shows the trend: price above the line is strength, below is weakness."], "EMA": ["Exponential moving average", "Like MA but gives more weight to recent candles, so it reacts faster. When a short EMA crosses above a long one, the trend often turns up."], "BOLL": ["Bollinger Bands", "A middle average with an upper and lower band. Price near the upper band is stretched high, near the lower band stretched low. Narrow bands often come before a big move."], "SAR": ["Parabolic SAR", "Dots below the candles mean an uptrend, above mean a downtrend. When the dots flip side, the trend may be changing. Often used to place a stop."], "VOL": ["Volume", "Amount traded on each candle. A move with high volume is more reliable than one with low volume."], "MACD": ["MACD", "Gap between a fast and a slow EMA. The MACD line crossing above its signal line is a buy signal, crossing below a sell signal. Bars show the strength."], "KDJ": ["KDJ", "Compares the close with the recent high and low. Above 80 the token is overbought, below 20 oversold. K crossing D gives the signal."], "RSI": ["RSI", "Speed of price moves, from 0 to 100. Above 70 overbought (it may drop), below 30 oversold (it may bounce)."], "StochRSI": ["Stochastic RSI", "RSI of the RSI: more sensitive, so it gives earlier but more frequent signals. Above 80 overbought, below 20 oversold."], "BIAS": ["BIAS", "How far the price is from its moving average, in percent. A large gap tends to close: price often comes back toward the average."]};
const C1 = "#f2a93b", C2 = "#e879f9", C3 = "#8b5cf6";

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;
const FIB_COLORS = ["#9ca3af", "#ef4444", "#f59e0b", "#22c55e", "currentColor", "#3b82f6", "#9ca3af"];

type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };
type DevTrade = { side: "buy" | "sell"; tokens: number; sol: number | null; usd: number | null; time: number; sig: string };
type DevData = { dev: string; hold: number | null; trades: DevTrade[] };
type P = { t: number; p: number };
type TwoPt = "trend" | "ray" | "ext" | "arrow" | "rect" | "fib";
/** Un tracé (couleur facultative : « fg » ou absente = couleur du texte) */
export type Drawing = { id: string; color?: string } & (
  | { kind: TwoPt; a: P; b: P }
  | { kind: "hline"; p: number }
  | { kind: "hray"; a: P }
  | { kind: "vline"; t: number }
  | { kind: "channel"; a: P; b: P; c: P }
  | { kind: "brush" | "hl"; pts: P[] }
);
type Tool = "cursor" | Drawing["kind"];
const TWO: Tool[] = ["trend", "ray", "ext", "arrow", "rect", "fib"];
/** Couleurs des tracés (« fg » = couleur du texte, lisible en clair et en sombre) */
const DRAW_COLORS = ["fg", "#22c55e", "#3b82f6", "#eab308", "#ef4444", "#ec4899", "#a855f7"];
const col = (c?: string) => (!c || c === "fg" ? "currentColor" : c);
/** Petites icônes des outils sans équivalent dans lucide */
const ico = (d: string) => function I({ className }: { className?: string }) { return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d={d} /></svg>; };
const RayIcon = ico("M4 18 20 6M4 18h.01");
const ExtIcon = ico("M2 20 22 4M8 15.2h.01M16 8.8h.01");
const HRayIcon = ico("M4 12h16M4 9v6");
const VLineIcon = ico("M12 3v18");
const ChannelIcon = ico("M3 15 15 4M9 20 21 9");
const FibIcon = ico("M3 4h18M3 9h18M3 13.5h18M3 18h18M3 21h18");
const TOOLS: [Tool, string, React.ComponentType<{ className?: string }>][] = [
  ["trend", "Trend line", TrendingUp], ["ray", "Ray", RayIcon], ["ext", "Extended line", ExtIcon], ["arrow", "Arrow", ArrowUpRight],
  ["hline", "Horizontal line", Minus], ["hray", "Horizontal ray", HRayIcon], ["vline", "Vertical line", VLineIcon], ["rect", "Rectangle", Square],
  ["channel", "Parallel channel", ChannelIcon], ["fib", "Fib retracement", FibIcon], ["brush", "Brush", Brush], ["hl", "Highlight", Highlighter],
];

/** Bougies à la seconde : construites à partir des derniers trades du token */
async function loadSecondBars(pool: string, mint: string, net: string, sec: number): Promise<Bar[]> {
  const r = await fetch(`/api/terminal/live-trades?network=${net}&pool=${encodeURIComponent(pool)}&mint=${encodeURIComponent(mint)}`);
  if (!r.ok) return [];
  const j = (await r.json()) as { trades?: { price: number; t: number; usd: number }[] };
  return candlesFromTrades(j.trades ?? [], sec);
}

async function loadBars(pool: string, tf: ProTf, net: string, mint: string, fresh = false): Promise<Bar[]> {
  if (SEC[tf]) return loadSecondBars(pool, mint, net, SEC[tf]!);
  const [unit, agg] = TF[tf as keyof typeof TF];
  return fetchOhlcv(net, pool, unit, agg, 300, fresh);
}

/** Prix lisible (2 décimales au-dessus de 1, sinon 4 chiffres significatifs) */
export function fmtP(p: number): string {
  if (!isFinite(p) || p <= 0) return "";
  if (p >= 1000) return p.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(p >= 100 ? 2 : 3);
  return p.toFixed(Math.min(14, Math.max(3, 3 - Math.floor(Math.log10(p)))));
}
const fmtMc = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`);
/** Axe en capitalisation, comme GMGN : 676.65K, 1.52M */
const fmtAxisMc = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(2)}K` : v.toFixed(2));

/** Prix d'un niveau de Fibonacci : 0 au point haut, 1 au point bas (retracement d'une hausse), ou l'inverse si le tracé descend */
export function fibPrice(a: number, b: number, level: number): number { return b - (b - a) * level; }

const KEY = (mint: string) => `om-draw:${mint}`;
function readDrawings(mint: string): Drawing[] { try { const v = JSON.parse(localStorage.getItem(KEY(mint)) ?? "[]"); return Array.isArray(v) ? v.slice(-60) : []; } catch { return []; } }
function writeDrawings(mint: string, d: Drawing[]) { try { localStorage.setItem(KEY(mint), JSON.stringify(d.slice(-60))); } catch { /* stockage indisponible */ } }

export function ProChart({ mint, pool, network = "solana", chain, mcapPerPrice, onLevel, title, logo = null, compact = false, showMc = false, extra = null }: {
  mint: string; pool: string; network?: string;
  /** logo du token (montré dans le replay vidéo) */
  logo?: string | null;
  /** bouton ajouté au bout des intervalles (choix du type de graphique) */
  extra?: React.ReactNode;
  /** mobile : sans barre d'outils de dessin, intervalles rares dans « Plus » */
  compact?: boolean;
  /** axe et repères en capitalisation au lieu du prix */
  showMc?: boolean;
  /** chaîne OM (solana, base…) : la dernière bougie vibre à chaque achat */
  chain?: string;
  /** nom affiché en plein écran (ex. « SOL ») */
  title?: string;
  /** capitalisation / prix : pour afficher la capitalisation de chaque niveau */
  mcapPerPrice: number | null;
  /** clic sur un niveau : prix du niveau et libellé (ex. « Fib 61.8% ») */
  onLevel?: (price: number, label: string) => void;
}) {
  const { tr } = useT();
  const box = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // Plein écran : celui du navigateur si possible, sinon le graphique couvre toute la fenêtre
  const [full, setFull] = useState(false);
  const toggleFull = () => {
    const el = root.current;
    if (!el) return;
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    if (full) { setFull(false); return; }
    if (el.requestFullscreen) el.requestFullscreen().then(() => setFull(true)).catch(() => setFull(true));
    else setFull(true);
  };
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = useRef<{ chart: any; series: any; bars: Bar[] } | null>(null);
  const pulse = useCandlePulse(mint, chain ?? (network === "solana" ? "solana" : null), useCallback(() => (api.current ? { chart: api.current.chart, series: api.current.series } : null), []));
  const [tf, setTfState] = useState<ProTf>("1H");
  const [overlay, setOverlayState] = useState<Overlay | null>("MA");
  const [sub, setSubState] = useState<Sub | null>("VOL");
  const [more, setMore] = useState(false);
  useEffect(() => {
    try {
      const o = localStorage.getItem("om-pro-ov"), u = localStorage.getItem("om-pro-sub");
      if (o) setOverlayState(o === "none" ? null : (OVERLAYS.includes(o as Overlay) ? (o as Overlay) : "MA"));
      if (u) setSubState(u === "none" ? null : (SUBS.includes(u as Sub) ? (u as Sub) : "VOL"));
    } catch { /* stockage indisponible */ }
  }, []);
  const setOverlay = (v: Overlay) => { const n = overlay === v ? null : v; setOverlayState(n); try { localStorage.setItem("om-pro-ov", n ?? "none"); } catch { /* stockage indisponible */ } };
  const setSub = (v: Sub) => { const n = sub === v ? null : v; setSubState(n); try { localStorage.setItem("om-pro-sub", n ?? "none"); } catch { /* stockage indisponible */ } };
  const k = showMc && mcapPerPrice && mcapPerPrice > 0 ? mcapPerPrice : null;
  useEffect(() => { try { const v = localStorage.getItem("om-pro-tf") as ProTf | null; if (v && PRO_TFS.includes(v)) setTfState(v); } catch { /* stockage indisponible */ } }, []);
  const setTf = (v: ProTf) => { setTfState(v); try { localStorage.setItem("om-pro-tf", v); } catch { /* stockage indisponible */ } };
  const [state, setState] = useState<"load" | "ok" | "empty">("load");
  const [tool, setTool] = useState<Tool>("cursor");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [pending, setPending] = useState<P | null>(null);
  // Canal parallèle : 2e point posé, on attend le 3e (largeur du canal)
  const [pending2, setPending2] = useState<P | null>(null);
  const [color, setColor] = useState("fg");
  const [showDraw, setShowDraw] = useState(true);
  const [panel, setPanel] = useState(false);
  // Pinceau / surligneur : trait en cours
  const stroke = useRef<P[] | null>(null);
  const [, setStrokeTick] = useState(0);
  useEffect(() => { try { const c = localStorage.getItem("om-draw-color"); if (c && DRAW_COLORS.includes(c)) setColor(c); if (localStorage.getItem("om-draw-show") === "0") setShowDraw(false); } catch { /* stockage indisponible */ } }, []);
  const pickColor = (c: string) => { setColor(c); try { localStorage.setItem("om-draw-color", c); } catch { /* stockage indisponible */ } };
  const toggleShow = () => setShowDraw((v) => { try { localStorage.setItem("om-draw-show", v ? "0" : "1"); } catch { /* stockage indisponible */ } return !v; });
  const [hoverPt, setHoverPt] = useState<P | null>(null);
  const [legend, setLegend] = useState<Bar | null>(null);
  // Membres d'OM qui ont tradé ce token (7 jours) : bulles avec leur avatar sur les bougies
  type OmTrade = { wallet: string; name: string; username: string | null; avatar: string | null; side: "buy" | "sell"; usd: number | null; time: number; tx: string };
  const [omTrades, setOmTrades] = useState<OmTrade[]>([]);
  const [showOm, setShowOm] = useState(true);
  // Replay vidéo des trades d'un membre d'OM (clic sur sa bulle)
  const [replayOf, setReplayOf] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    const load = () => fetch(`/api/terminal/om-traders?mint=${mint}`).then((r) => r.json()).then((j) => { if (!off) setOmTrades(j.trades ?? []); }).catch(() => {});
    load();
    const every = setInterval(() => { if (document.visibilityState === "visible") load(); }, 30_000);
    return () => { off = true; clearInterval(every); };
  }, [mint]);
  // KOLs (kolscan, pump.fun) et traders passés par l'app Fomo : bulles avec leur photo sur les bougies
  const [kolTrades, setKolTrades] = useState<OmTrade[]>([]);
  const [showKol, setShowKol] = useState(true);
  const kolSet = useRef<Set<string>>(new Set());
  useEffect(() => {
    setKolTrades([]);
    if (network !== "solana") return;
    let off = false;
    const load = async () => {
      try {
        const [kols, r] = await Promise.all([loadKols(), fetch(`/api/terminal/live-trades?network=solana&pool=${encodeURIComponent(pool)}&mint=${encodeURIComponent(mint)}`)]);
        if (!r.ok) return;
        const j = (await r.json()) as { trades?: { tx: string; wallet: string; side: "buy" | "sell"; usd: number; t: number; via?: "fomo" }[] };
        const list: OmTrade[] = [];
        for (const t of j.trades ?? []) {
          const k = kols.get(t.wallet);
          if (!k && t.via !== "fomo") continue;
          if (k) kolSet.current.add(t.wallet);
          const name = k?.name || t.wallet.slice(0, 4);
          list.push({ wallet: t.wallet, name, username: null, avatar: k?.image ?? (t.via === "fomo" ? "/fomo/avatar.png" : null), side: t.side, usd: t.usd || null, time: Math.floor(t.t / 1000), tx: t.tx });
        }
        if (!off) setKolTrades((old) => {
          const m = new Map(old.map((x) => [x.tx + x.side, x]));
          for (const x of list) m.set(x.tx + x.side, x);
          return [...m.values()].sort((a, b) => b.time - a.time).slice(0, 300);
        });
      } catch { /* réseau */ }
    };
    load();
    const every = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20_000);
    return () => { off = true; clearInterval(every); };
  }, [mint, pool, network]);
  // Achats et ventes du dev du token (Solana), lus sur la blockchain : bulle « DEV » et liste de son activité
  const [dev, setDev] = useState<DevData | null>(null);
  const [showDev, setShowDev] = useState(true);
  const [devSheet, setDevSheet] = useState(false);
  useEffect(() => {
    setDev(null);
    if (network !== "solana") return;
    let off = false;
    const load = () => fetch(`/api/terminal/dev-activity?mint=${mint}`).then((r) => r.json()).then((j: DevData) => { if (!off && j?.dev) setDev(j); }).catch(() => {});
    load();
    const every = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60_000);
    return () => { off = true; clearInterval(every); };
  }, [mint, network]);
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((x) => x + 1), []);

  useEffect(() => { setDrawings(readDrawings(mint)); setPending(null); setPending2(null); setTool("cursor"); }, [mint]);
  const save = (d: Drawing[]) => { setDrawings(d); writeDrawings(mint, d); };
  const add = (d: Drawing) => { save([...drawings, d]); setPending(null); setPending2(null); setTool("cursor"); if (!showDraw) toggleShow(); };
  const undo = () => { if (pending || pending2) { setPending(null); setPending2(null); return; } save(drawings.slice(0, -1)); };
  const choose = (k: Tool) => { setTool(k); setPending(null); setPending2(null); setPanel(false); };

  // Esc : annule le tracé en cours
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setPending(null); setPending2(null); setTool("cursor"); if (!document.fullscreenElement) setFull(false); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // Données pas encore là (GeckoTerminal occupé) : nouveaux essais espacés avant d'afficher « indisponible »
  const [retry, setRetry] = useState(0);
  useEffect(() => { setRetry(0); }, [pool, tf, network]);
  useEffect(() => {
    if (!pool || !box.current) { setState("empty"); return; }
    let dead = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let chart: any = null;
    setState("load");
    let timer: ReturnType<typeof setInterval> | null = null;
    (async () => {
      try {
        const [bars, lw] = await Promise.all([loadBars(pool, tf, network, mint).catch(() => []), import("lightweight-charts")]);
        if (dead || !box.current) return;
        if (bars.length < 2) {
          if (retry < 4) { const t = setTimeout(() => { if (!dead) setRetry((r) => r + 1); }, 2500 * (retry + 1)); timer = t as unknown as ReturnType<typeof setInterval>; return; }
          setState("empty"); return;
        }
        const dark = document.documentElement.classList.contains("dark");
        const text = dark ? "#8b8b94" : "#71717a", grid = dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
        const fmt = (p: number) => (k ? fmtAxisMc(p * k) : fmtP(p));
        chart = lw.createChart(box.current, {
          width: box.current.clientWidth, height: box.current.clientHeight,
          layout: { background: { type: lw.ColorType.Solid, color: "transparent" }, textColor: text, fontSize: 11, attributionLogo: false, panes: { separatorColor: grid } },
          grid: { vertLines: { color: grid }, horzLines: { color: grid } },
          rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.06 } },
          timeScale: { borderVisible: false, timeVisible: tf !== "1D", secondsVisible: !!SEC[tf], rightOffset: 6 },
          crosshair: { mode: 0 },
        });
        const series = chart.addSeries(lw.CandlestickSeries, {
          upColor: "#22c55e", downColor: "#ef4444", wickUpColor: "#22c55e", wickDownColor: "#ef4444", borderVisible: false,
          priceFormat: { type: "custom", formatter: fmt, minMove: 1e-10 },
        });
        const line = (color: string, pane = 0, extra: object = {}) => chart.addSeries(lw.LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra }, pane);
        // Courbes de l'indicateur choisi sur le prix, et du panneau du bas
        const ov: { s: unknown; f: (b: Bar[]) => { time: number; value: number }[] }[] = [];
        if (overlay === "MA") for (const [n, c] of [[7, C1], [25, C2], [99, C3]] as const) ov.push({ s: line(c), f: (b) => smaPts(b, n) });
        if (overlay === "EMA") for (const [n, c] of [[7, C1], [25, C2], [99, C3]] as const) ov.push({ s: line(c), f: (b) => ema(b, n) });
        if (overlay === "BOLL") { ov.push({ s: line(C1), f: (b) => boll(b).mid }); ov.push({ s: line(C2), f: (b) => boll(b).up }); ov.push({ s: line(C3), f: (b) => boll(b).lo }); }
        if (overlay === "SAR") ov.push({ s: line(C2, 0, { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 }), f: (b) => sar(b) });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sp: { s: any; f: (b: Bar[]) => { time: number; value: number; color?: string }[] }[] = [];
        if (sub === "VOL") sp.push({ s: chart.addSeries(lw.HistogramSeries, { priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false }, 1), f: (b) => b.map((x) => ({ time: x.time, value: x.volume, color: x.close >= x.open ? "rgba(34,197,94,0.5)" : "rgba(239,68,68,0.5)" })) });
        if (sub === "MACD") {
          sp.push({ s: chart.addSeries(lw.HistogramSeries, { lastValueVisible: false, priceLineVisible: false }, 1), f: (b) => macd(b).hist.map((p) => ({ ...p, color: p.value >= 0 ? "rgba(34,197,94,0.6)" : "rgba(239,68,68,0.6)" })) });
          sp.push({ s: line(C1, 1), f: (b) => macd(b).dif }); sp.push({ s: line(C2, 1), f: (b) => macd(b).dea });
        }
        if (sub === "KDJ") { sp.push({ s: line(C1, 1), f: (b) => kdj(b).K }); sp.push({ s: line(C2, 1), f: (b) => kdj(b).D }); sp.push({ s: line(C3, 1), f: (b) => kdj(b).J }); }
        if (sub === "RSI") { sp.push({ s: line(C2, 1), f: (b) => rsi(b, 14) }); sp.push({ s: line(C1, 1), f: (b) => rsi(b, 6) }); }
        if (sub === "StochRSI") { sp.push({ s: line(C1, 1), f: (b) => stochRsi(b).K }); sp.push({ s: line(C2, 1), f: (b) => stochRsi(b).D }); }
        if (sub === "BIAS") for (const [n, c] of [[6, C1], [12, C2], [24, C3]] as const) sp.push({ s: line(c, 1), f: (b) => bias(b, n) });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const markers = (lw as any).createSeriesMarkers ? (lw as any).createSeriesMarkers(series, []) : null;

        const fill = (b: Bar[]) => {
          series.setData(b.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          for (const o of ov) (o.s as any).setData(o.f(b));
          for (const o of sp) o.s.setData(o.f(b));
          // Plus haut et plus bas affichés sur les bougies
          if (markers && b.length) {
            let hi = 0, lo = 0;
            b.forEach((x, i) => { if (x.high > b[hi].high) hi = i; if (x.low < b[lo].low) lo = i; });
            const col = dark ? "#d4d4d8" : "#52525b";
            const m = [
              { time: b[hi].time, position: "aboveBar", shape: "arrowDown", color: col, size: 0.6, text: fmt(b[hi].high) },
              { time: b[lo].time, position: "belowBar", shape: "arrowUp", color: col, size: 0.6, text: fmt(b[lo].low) },
            ].sort((x, y) => x.time - y.time);
            markers.setMarkers(hi === lo ? [m[0]] : m);
          }
          if (api.current) api.current.bars = b;
        };
        api.current = { chart, series, bars };
        fill(bars);
        try { if (sp.length) chart.panes()[1]?.setHeight(Math.round(box.current.clientHeight * 0.24)); } catch { /* panneau absent */ }
        chart.timeScale().fitContent();
        chart.timeScale().subscribeVisibleLogicalRangeChange(redraw);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        chart.subscribeCrosshairMove((param: any) => {
          const cur = api.current?.bars ?? bars;
          const i = param?.logical != null ? Math.round(param.logical) : -1;
          setLegend(i >= 0 && i < cur.length ? cur[i] : null);
        });
        setLegend(null);
        setState("ok");
        setTimeout(redraw, 0);
        // Bougies à la seconde : mises à jour toutes les 5 secondes
        if (SEC[tf]) timer = setInterval(() => {
          if (document.visibilityState !== "visible") return;
          loadSecondBars(pool, mint, network, SEC[tf]!).then((nb) => { if (!dead && nb.length >= 2) fill(nb); }).catch(() => {});
        }, 5000);
        // Autres intervalles : rafraîchies toutes les 20 secondes (la dernière bougie suit l'heure, même sans échange)
        else timer = setInterval(() => {
          if (document.visibilityState !== "visible") return;
          loadBars(pool, tf, network, mint, true).then((nb) => { if (!dead && nb.length >= 2) fill(nb); }).catch(() => {});
        }, 20_000);
      } catch (e) { console.error("[pro-chart]", e); if (!dead) setState("empty"); }
    })();
    let lastW = 0;
    const ro = new ResizeObserver(() => {
      if (!chart || !box.current) return;
      const w = box.current.clientWidth;
      chart.applyOptions({ width: w, height: box.current.clientHeight });
      // Largeur changée (liste repliée, fenêtre) : le graphique reprend toute la place
      if (Math.abs(w - lastW) > 40) { lastW = w; try { chart.timeScale().fitContent(); } catch { /* retiré */ } }
      redraw();
    });
    ro.observe(box.current);
    return () => { dead = true; if (timer) clearInterval(timer); ro.disconnect(); api.current = null; try { chart?.remove(); } catch { /* déjà retiré */ } };
  }, [pool, tf, network, redraw, mint, overlay, sub, k, retry]);

  // Conversions temps/prix <-> écran (le temps est interpolé entre les bougies : les tracés suivent tous les intervalles)
  const xOf = (t: number): number | null => {
    const a = api.current; if (!a) return null;
    const b = a.bars, n = b.length;
    let i = 0, lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m].time <= t) lo = m; else hi = m - 1; }
    i = lo;
    const step = n > 1 ? b[1].time - b[0].time : 60;
    const frac = i < n - 1 ? (t - b[i].time) / (b[i + 1].time - b[i].time) : (t - b[n - 1].time) / step;
    const x = a.chart.timeScale().logicalToCoordinate(i + frac);
    return x == null ? null : x;
  };
  const yOf = (p: number): number | null => { const v = api.current?.series.priceToCoordinate(p); return v == null ? null : v; };
  const ptAt = (x: number, y: number): P | null => {
    const a = api.current; if (!a) return null;
    const l = a.chart.timeScale().coordinateToLogical(x), p = a.series.coordinateToPrice(y);
    if (l == null || p == null || !(p > 0)) return null;
    const b = a.bars, n = b.length, step = n > 1 ? b[1].time - b[0].time : 60;
    const i = Math.max(0, Math.min(n - 1, Math.floor(l)));
    const t = l >= n - 1 ? b[n - 1].time + (l - (n - 1)) * step : b[i].time + (l - i) * (b[Math.min(n - 1, i + 1)].time - b[i].time);
    return { t, p };
  };

  const at = (e: { clientX: number; clientY: number; currentTarget: Element }) => { const r = e.currentTarget.getBoundingClientRect(); return ptAt(e.clientX - r.left, e.clientY - r.top); };
  function onOverlay(e: React.MouseEvent<SVGSVGElement>) {
    if (tool === "cursor" || tool === "brush" || tool === "hl") return;
    const pt = at(e);
    if (!pt) return;
    const id = Math.random().toString(36).slice(2, 9), c = color;
    if (tool === "hline") return add({ id, color: c, kind: "hline", p: pt.p });
    if (tool === "hray") return add({ id, color: c, kind: "hray", a: pt });
    if (tool === "vline") return add({ id, color: c, kind: "vline", t: pt.t });
    if (!pending) { setPending(pt); return; }
    if (tool === "channel") {
      if (!pending2) { setPending2(pt); return; }
      return add({ id, color: c, kind: "channel", a: pending, b: pending2, c: pt });
    }
    if (TWO.includes(tool)) add({ id, color: c, kind: tool as TwoPt, a: pending, b: pt });
  }
  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (stroke.current) { const pt = at(e); if (pt) { stroke.current.push(pt); setStrokeTick((x) => x + 1); } return; }
    if (!pending) return;
    setHoverPt(at(e));
  }
  // Pinceau et surligneur : on dessine en glissant (souris ou doigt)
  function onDown(e: React.PointerEvent<SVGSVGElement>) {
    if (tool !== "brush" && tool !== "hl") return;
    const pt = at(e); if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = [pt];
  }
  function onUp() {
    const pts = stroke.current; stroke.current = null;
    if (!pts || pts.length < 2 || (tool !== "brush" && tool !== "hl")) return;
    // Un point sur deux au-delà de 200 points : tracés légers à garder
    const light = pts.length > 200 ? pts.filter((_, i) => i % 2 === 0) : pts;
    add({ id: Math.random().toString(36).slice(2, 9), color, kind: tool, pts: light.map((q) => ({ t: Math.round(q.t), p: q.p })) });
  }

  const W = box.current?.clientWidth ?? 0, axis = 64, right = Math.max(0, W - axis);
  const mc = (p: number) => (mcapPerPrice && mcapPerPrice > 0 ? ` ${fmtMc(p * mcapPerPrice)}` : "");

  function renderFib(d: { id: string; a: P; b: P }, preview = false) {
    const xa = xOf(Math.min(d.a.t, d.b.t)); if (xa == null) return null;
    const hi = Math.max(d.a.p, d.b.p), lo = Math.min(d.a.p, d.b.p);
    // Tracé vers le haut : 0 en haut (retracement d'une hausse). Vers le bas : 0 en bas.
    const upMove = d.b.t >= d.a.t ? d.b.p >= d.a.p : d.a.p >= d.b.p;
    const start = upMove ? hi : lo, end = upMove ? lo : hi;
    return (
      <g key={d.id} opacity={preview ? 0.6 : 1}>
        {FIB_LEVELS.map((lv, k) => {
          const p = fibPrice(end, start, lv), y = yOf(p);
          if (y == null) return null;
          const col = FIB_COLORS[k], label = `${lv} (${fmtP(p)})${mc(p)}`;
          return (
            <g key={lv} className="text-foreground">
              <line x1={Math.max(0, xa)} x2={right} y1={y} y2={y} stroke={col} strokeWidth={lv === 0.618 ? 1.6 : 1} strokeDasharray={lv === 0.618 ? undefined : "4 4"} />
              {!preview && (
                <g style={{ cursor: "pointer", pointerEvents: "auto" }} onClick={(e) => { e.stopPropagation(); onLevel?.(p, `Fib ${(lv * 100).toFixed(1)}%`); }}>
                  <rect x={Math.max(0, xa)} y={y - 6} width={Math.max(0, right - Math.max(0, xa))} height={12} fill="transparent" />
                  <text x={Math.max(4, xa + 4)} y={y - 4} fontSize={11} fontWeight={700} fill={col} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">{label}</text>
                </g>
              )}
            </g>
          );
        })}
      </g>
    );
  }

  /** Un tracé à l'écran (aperçu en pointillés pendant qu'on le pose) */
  function renderDrawing(d: Drawing, preview = false): React.ReactNode {
    const stroke = col(d.color), dash = preview ? "5 4" : undefined, H = box.current?.clientHeight ?? 0;
    const sw = 1.6;
    if (d.kind === "fib") return renderFib(d, preview);
    if (d.kind === "hline") {
      const y = yOf(d.p); if (y == null) return null;
      return (
        <g key={d.id} className="text-foreground" style={{ cursor: "pointer", pointerEvents: "auto" }} onClick={(e) => { e.stopPropagation(); onLevel?.(d.p, tr("Line")); }}>
          <line x1={0} x2={right} y1={y} y2={y} stroke={stroke} strokeWidth={1.2} />
          <rect x={0} y={y - 6} width={right} height={12} fill="transparent" />
          <text x={6} y={y - 4} fontSize={11} fontWeight={700} fill={stroke} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">{fmtP(d.p)}{mc(d.p)}</text>
        </g>
      );
    }
    if (d.kind === "hray") {
      const x = xOf(d.a.t), y = yOf(d.a.p); if (x == null || y == null) return null;
      return (
        <g key={d.id} className="text-foreground" style={{ cursor: "pointer", pointerEvents: "auto" }} onClick={(e) => { e.stopPropagation(); onLevel?.(d.a.p, tr("Line")); }}>
          <line x1={x} x2={right} y1={y} y2={y} stroke={stroke} strokeWidth={1.2} /><circle cx={x} cy={y} r={3} fill={stroke} />
          <text x={x + 6} y={y - 4} fontSize={11} fontWeight={700} fill={stroke} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">{fmtP(d.a.p)}{mc(d.a.p)}</text>
        </g>
      );
    }
    if (d.kind === "vline") { const x = xOf(d.t); return x == null ? null : <line key={d.id} className="text-foreground" x1={x} x2={x} y1={0} y2={H} stroke={stroke} strokeWidth={1.2} strokeDasharray={dash} />; }
    if ("pts" in d) {
      const pts = d.pts.map((q) => [xOf(q.t), yOf(q.p)]).filter((q): q is [number, number] => q[0] != null && q[1] != null);
      if (pts.length < 2) return null;
      return <polyline key={d.id} className="text-foreground" points={pts.map((q) => q.join(",")).join(" ")} fill="none" stroke={stroke} strokeWidth={d.kind === "hl" ? 14 : 2} strokeOpacity={d.kind === "hl" ? 0.32 : 1} strokeLinecap="round" strokeLinejoin="round" />;
    }
    const x1 = xOf(d.a.t), y1 = yOf(d.a.p), x2 = xOf(d.b.t), y2 = yOf(d.b.p);
    if (x1 == null || y1 == null || x2 == null || y2 == null) return null;
    const far = (ax: number, ay: number, bx: number, by: number) => { const dx = bx - ax, dy = by - ay, n = Math.hypot(dx, dy) || 1; return [ax + (dx / n) * 1e4, ay + (dy / n) * 1e4]; };
    if (d.kind === "trend") return <line key={d.id} className="text-foreground" x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />;
    if (d.kind === "ray") { const [fx, fy] = far(x1, y1, x2, y2); return <g key={d.id} className="text-foreground"><line x1={x1} y1={y1} x2={fx} y2={fy} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} /><circle cx={x1} cy={y1} r={3} fill={stroke} /></g>; }
    if (d.kind === "ext") { const [fx, fy] = far(x1, y1, x2, y2), [bx, by] = far(x2, y2, x1, y1); return <line key={d.id} className="text-foreground" x1={bx} y1={by} x2={fx} y2={fy} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />; }
    if (d.kind === "arrow") {
      const a = Math.atan2(y2 - y1, x2 - x1), L = 12;
      const h = `M${x2} ${y2}L${x2 - L * Math.cos(a - 0.45)} ${y2 - L * Math.sin(a - 0.45)}L${x2 - L * Math.cos(a + 0.45)} ${y2 - L * Math.sin(a + 0.45)}Z`;
      return <g key={d.id} className="text-foreground"><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={2} strokeDasharray={dash} /><path d={h} fill={stroke} /></g>;
    }
    if (d.kind === "rect") return <rect key={d.id} className="text-foreground" x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} fill={stroke} fillOpacity={0.12} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />;
    if (d.kind === "channel") {
      // 2e ligne parallèle, décalée du prix du 3e point par rapport à la 1re ligne à son instant
      const slope = d.b.t !== d.a.t ? (d.b.p - d.a.p) / (d.b.t - d.a.t) : 0;
      const off = d.c.p - (d.a.p + slope * (d.c.t - d.a.t));
      const y3 = yOf(d.a.p + off), y4 = yOf(d.b.p + off);
      if (y3 == null || y4 == null) return null;
      return (
        <g key={d.id} className="text-foreground">
          <path d={`M${x1} ${y1}L${x2} ${y2}L${x2} ${y4}L${x1} ${y3}Z`} fill={stroke} fillOpacity={0.08} />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          <line x1={x1} y1={y3} x2={x2} y2={y4} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          <line x1={x1} y1={(y1 + y3) / 2} x2={x2} y2={(y2 + y4) / 2} stroke={stroke} strokeWidth={1} strokeDasharray="3 4" opacity={0.6} />
        </g>
      );
    }
    return null;
  }

  // Appui long sur un indicateur : petite fenêtre qui explique son rôle
  const [help, setHelp] = useState<{ k: Overlay | Sub; x: number; y: number } | null>(null);
  const held = useRef(false);
  const closeHelp = useCallback(() => setHelp(null), []);
  const holdT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hold = (k: Overlay | Sub) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      held.current = false;
      const r = e.currentTarget.getBoundingClientRect();
      if (holdT.current) clearTimeout(holdT.current);
      holdT.current = setTimeout(() => { held.current = true; setHelp({ k, x: r.left + r.width / 2, y: r.top }); try { navigator.vibrate?.(15); } catch { /* non pris en charge */ } }, 450);
    },
    onPointerUp: () => { if (holdT.current) clearTimeout(holdT.current); },
    onPointerLeave: () => { if (holdT.current) clearTimeout(holdT.current); },
    onPointerCancel: () => { if (holdT.current) clearTimeout(holdT.current); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return (
    <div ref={root} className={`flex h-full flex-col bg-background ${full ? "fixed inset-0 z-[120]" : ""}`}>
      <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
        {full && title && <span className="mr-2 pl-1 text-[14px] font-bold text-foreground">{title}</span>}
        {(compact ? MAIN_TFS : PRO_TFS).map((k) => (
          <button key={k} onClick={() => { setTf(k); setMore(false); }} className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${tf === k ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{k}</button>
        ))}
        {compact && (
          <span className="relative">
            <button onClick={() => setMore((v) => !v)} className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${!MAIN_TFS.includes(tf) ? "bg-muted text-foreground" : "text-muted-foreground"}`}>
              {!MAIN_TFS.includes(tf) ? tf : tr("More")} ▾
            </button>
            {more && (
              <span className="absolute left-0 top-full z-20 mt-1 flex flex-col rounded-xl border border-border bg-background p-1 shadow-lg">
                {PRO_TFS.filter((x) => !MAIN_TFS.includes(x)).map((x) => (
                  <button key={x} onClick={() => { setTf(x); setMore(false); }} className={`rounded-lg px-4 py-1.5 text-left text-[12px] font-semibold ${tf === x ? "bg-muted" : ""}`}>{x}</button>
                ))}
              </span>
            )}
          </span>
        )}
        {extra}
        {legend && !compact && (
          <span className="num ml-3 truncate text-[11px] text-muted-foreground">
            O <span className={legend.close >= legend.open ? "text-up" : "text-down"}>{fmtP(legend.open)}</span>{" "}
            H <span className={legend.close >= legend.open ? "text-up" : "text-down"}>{fmtP(legend.high)}</span>{" "}
            L <span className={legend.close >= legend.open ? "text-up" : "text-down"}>{fmtP(legend.low)}</span>{" "}
            C <span className={legend.close >= legend.open ? "text-up" : "text-down"}>{fmtP(legend.close)}</span>
          </span>
        )}
        <span className="ml-auto flex items-center gap-2 text-[11px] font-semibold">
          {/* Outils de dessin (téléphone, et tous les outils sur ordinateur) */}
          <button onClick={() => setPanel(true)} title={tr("Drawing tools")} aria-label={tr("Drawing tools")}
            className={`flex size-7 items-center justify-center rounded-md ${tool !== "cursor" ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"} ${compact ? "" : "lg:hidden"}`}>
            <Pencil className="size-4" />
          </button>
          {dev && dev.trades.length > 0 && (
            <button onClick={() => setShowDev((v) => !v)} aria-pressed={showDev} title={tr("Dev activity")}
              className={`rounded-md px-2 py-1 text-[11px] font-bold ${showDev ? "bg-muted text-foreground" : "text-muted-foreground"}`}>DEV</button>
          )}
          {kolTrades.length > 0 && (
            <button onClick={() => setShowKol((v) => !v)} aria-pressed={showKol} title={tr("KOL and Fomo traders on the chart")}
              className={`rounded-md px-2 py-1 text-[11px] font-bold ${showKol ? "bg-muted text-foreground" : "text-muted-foreground"}`}>KOL</button>
          )}
          {omTrades.length > 0 && (
            <button onClick={() => setShowOm((v) => !v)} aria-pressed={showOm} title={tr("OM traders on the chart")}
              className={`rounded-md px-2 py-1 text-[11px] font-bold ${showOm ? "bg-muted text-foreground" : "text-muted-foreground"}`}>OM</button>
          )}
          <button onClick={toggleFull} title={full ? tr("Exit full screen") : tr("Full screen")} aria-label={full ? tr("Exit full screen") : tr("Full screen")}
            className="ml-1 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        </span>
      </div>
      <div className="flex min-h-0 flex-1">
        {/* Outils de dessin (ordinateur) : les plus utilisés, puis « tous les outils », annuler, afficher, effacer */}
        <div className={`w-11 shrink-0 flex-col items-center gap-1.5 overflow-y-auto border-r border-border py-2 scrollbar-none ${compact ? "hidden" : "hidden lg:flex"}`}>
          {([["cursor", "Cursor", MousePointer2], ...TOOLS.filter(([k]) => ["trend", "ray", "hline", "rect", "fib", "brush"].includes(k))] as [Tool, string, React.ComponentType<{ className?: string }>][]).map(([k, label, Icon]) => (
            <button key={k} onClick={() => choose(k)} title={tr(label)} aria-label={tr(label)} aria-pressed={tool === k}
              className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tool === k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
              <Icon className="size-4" />
            </button>
          ))}
          <button onClick={() => setPanel(true)} title={tr("Drawing tools")} aria-label={tr("Drawing tools")} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <span className="size-3.5 rounded-full ring-2 ring-offset-1 ring-offset-background" style={{ background: color === "fg" ? "var(--foreground)" : color, ["--tw-ring-color" as string]: color === "fg" ? "var(--foreground)" : color }} />
          </button>
          <span className="my-0.5 h-px w-6 shrink-0 bg-border" />
          <button onClick={undo} disabled={!drawings.length && !pending} title={tr("Undo")} aria-label={tr("Undo")} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"><Undo2 className="size-4" /></button>
          <button onClick={toggleShow} title={showDraw ? tr("Hide drawings") : tr("Show drawings")} aria-label={showDraw ? tr("Hide drawings") : tr("Show drawings")} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">{showDraw ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
          <button onClick={() => { save([]); setPending(null); setPending2(null); }} title={tr("Clear drawings")} aria-label={tr("Clear drawings")} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <Trash2 className="size-4" />
          </button>
        </div>
        <div className="relative min-w-0 flex-1">
          <div ref={box} className="absolute inset-0" />
          {state === "ok" && <CandlePulse g={pulse} />}
          {state === "ok" && showKol && kolTrades.length > 0 && <OmBubbles trades={kolTrades} api={api} xOf={xOf} yOf={yOf} onPick={(w) => window.open(kolSet.current.has(w) ? `https://kolscan.io/account/${w}` : `https://solscan.io/account/${w}`, "_blank", "noopener")} />}
          {state === "ok" && showOm && omTrades.length > 0 && <OmBubbles trades={omTrades} api={api} xOf={xOf} yOf={yOf} onPick={setReplayOf} />}
          {state === "ok" && showDev && dev && dev.trades.length > 0 && <DevBubbles trades={dev.trades} api={api} xOf={xOf} yOf={yOf} onPick={() => setDevSheet(true)} />}
          {devSheet && dev && <DevSheet dev={dev} bars={(api.current?.bars ?? []) as Bar[]} mcapPerPrice={mcapPerPrice} onClose={() => setDevSheet(false)} />}
          {replayOf && <TradeReplay input={{ mint, pool, network, symbol: title ?? "", name: title, logo, mcapPerPrice, wallet: replayOf }} onClose={() => setReplayOf(null)} />}
          {state === "ok" && (
            <svg className="absolute inset-0 h-full w-full" style={{ zIndex: 5, pointerEvents: tool === "cursor" ? "none" : "all", cursor: tool === "cursor" ? "default" : "crosshair", touchAction: tool === "cursor" ? "auto" : "none" }}
              onClick={onOverlay} onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp}>
              {showDraw && drawings.map((d) => renderDrawing(d))}
              {stroke.current && stroke.current.length > 1 && renderDrawing({ id: "stroke", color, kind: tool === "hl" ? "hl" : "brush", pts: stroke.current }, true)}
              {pending && hoverPt && (tool === "channel"
                ? renderDrawing(pending2 ? { id: "preview", color, kind: "channel", a: pending, b: pending2, c: hoverPt } : { id: "preview", color, kind: "trend", a: pending, b: hoverPt }, true)
                : TWO.includes(tool) ? renderDrawing({ id: "preview", color, kind: tool as TwoPt, a: pending, b: hoverPt }, true) : null)}
              {pending && (() => { const x = xOf(pending.t), y = yOf(pending.p); return x == null || y == null ? null : <circle cx={x} cy={y} r={5} fill="none" stroke="currentColor" strokeWidth={2} className="text-foreground" />; })()}
            </svg>
          )}
          {tool !== "cursor" && state === "ok" && (
            <p className="pointer-events-none absolute left-3 top-2 z-[6] rounded-md bg-background/90 px-2 py-1 text-[11px] font-semibold text-muted-foreground">
              {tool === "hline" || tool === "hray" || tool === "vline" ? tr("Click the chart to place the line")
                : tool === "brush" || tool === "hl" ? tr("Draw on the chart")
                : tool === "channel" && pending2 ? tr("Click to set the channel width")
                : pending ? tr("Click the second point") : tool === "fib" ? tr("Click the low, then the high") : tr("Click the first point")}
            </p>
          )}
          {state !== "ok" && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              {state === "load" ? <Mirage className="size-5" /> : tr("Chart unavailable")}
            </div>
          )}
        </div>
      </div>
      {/* Plein écran : les derniers trades sous le graphique */}
      {full && chain && pool && (
        <div className="h-[32%] min-h-[160px] shrink-0 overflow-y-auto border-t border-border px-3 pt-2">
          <p className="mb-1 text-[14px] font-bold">{tr("Trades")}</p>
          <LiveTrades chain={chain as TerminalChain} pool={pool} mint={mint} />
        </div>
      )}
      {/* Indicateurs : un sur le prix, un dans le panneau du bas (un 2e appui les retire) */}
      <div className="scrollbar-none flex items-center gap-0.5 overflow-x-auto border-t border-border px-1.5 py-1">
        {OVERLAYS.map((o) => (
          <button key={o} {...hold(o)} onClick={() => { if (held.current) { held.current = false; return; } setOverlay(o); }} className={`shrink-0 select-none [-webkit-touch-callout:none] rounded-md px-2.5 py-1 text-[12px] font-semibold ${overlay === o ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{o}</button>
        ))}
        <span className="mx-1 h-4 w-px shrink-0 bg-border" />
        {SUBS.map((o) => (
          <button key={o} {...hold(o)} onClick={() => { if (held.current) { held.current = false; return; } setSub(o); }} className={`shrink-0 select-none [-webkit-touch-callout:none] rounded-md px-2.5 py-1 text-[12px] font-semibold ${sub === o ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{o}</button>
        ))}
      </div>
      {help && createPortal(<IndHelp k={help.k} x={help.x} y={help.y} onClose={closeHelp} />, document.body)}
      {panel && (
        <DrawPanel tool={tool} color={color} show={showDraw} canUndo={drawings.length > 0 || !!pending}
          onTool={choose} onColor={pickColor} onShow={toggleShow} onUndo={undo} onClear={() => { save([]); setPending(null); setPending2(null); }} onClose={() => setPanel(false)} />
      )}
      {tool !== "cursor" && compact && (
        <div className="flex items-center gap-2 border-t border-border px-2 py-1.5">
          <span className="text-[12px] font-semibold text-muted-foreground">{tr(TOOLS.find(([k]) => k === tool)?.[1] ?? "")}</span>
          <button onClick={undo} className="ml-auto flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-[12px] font-bold"><Undo2 className="size-3.5" />{tr("Undo")}</button>
          <button onClick={() => choose("cursor")} className="flex h-8 items-center rounded-full bg-foreground px-3 text-[12px] font-bold text-background">{tr("Done")}</button>
        </div>
      )}
      {drawings.some((d) => d.kind === "fib") && (
        <p className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">{tr("Click a Fibonacci level or a line to set your limit order there.")}</p>
      )}
    </div>
  );
}

/** Panneau « Outils de dessin » : tous les outils, la couleur, afficher les tracés, annuler, tout effacer. */
function DrawPanel({ tool, color, show, canUndo, onTool, onColor, onShow, onUndo, onClear, onClose }: {
  tool: Tool; color: string; show: boolean; canUndo: boolean;
  onTool: (t: Tool) => void; onColor: (c: string) => void; onShow: () => void; onUndo: () => void; onClear: () => void; onClose: () => void;
}) {
  const { tr } = useT();
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 md:items-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-t-[28px] border-t border-border bg-background px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 md:rounded-[28px] md:border">
        <div className="relative mb-3 flex items-center justify-center">
          <span className="text-[17px] font-bold">{tr("Drawing tools")}</span>
          <button onClick={onClose} aria-label={tr("Close")} className="absolute right-0 flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {TOOLS.map(([k, label, Icon]) => (
            <button key={k} onClick={() => onTool(k)} aria-pressed={tool === k}
              className={`flex h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl px-1 text-center text-[11px] font-semibold leading-tight ${tool === k ? "bg-foreground text-background" : "bg-muted/70 text-foreground"}`}>
              <Icon className="size-5" />{tr(label)}
            </button>
          ))}
        </div>
        <p className="mb-2 mt-4 text-[14px] font-bold">{tr("Color")}</p>
        <div className="flex gap-3">
          {DRAW_COLORS.map((c) => (
            <button key={c} onClick={() => onColor(c)} aria-label={c === "fg" ? tr("Default") : c} aria-pressed={color === c}
              className={`size-8 rounded-full ${color === c ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`} style={{ background: c === "fg" ? "var(--foreground)" : c }} />
          ))}
        </div>
        <button onClick={onShow} className="mt-4 flex w-full items-center justify-between py-1 text-[14px] font-bold">
          {tr("Show drawings")}
          <span className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${show ? "bg-[#22c55e]" : "bg-muted"}`}><span className={`size-5 rounded-full bg-white transition-transform ${show ? "translate-x-5" : ""}`} /></span>
        </button>
        <div className="mt-3 flex gap-3">
          <button onClick={onUndo} disabled={!canUndo} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-muted text-[14px] font-bold disabled:opacity-40"><Undo2 className="size-4" />{tr("Undo")}</button>
          <button onClick={() => { onClear(); onClose(); }} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-muted text-[14px] font-bold text-down"><Trash2 className="size-4" />{tr("Clear all")}</button>
        </div>
      </div>
    </div>
  );
}

/** Bulle « DEV » sur les bougies où le dev a acheté (dessous) ou vendu (dessus), avec le nombre de trades. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function DevBubbles({ trades, api, xOf, yOf, onPick }: { trades: DevTrade[]; api: React.MutableRefObject<any>; xOf: (t: number) => number | null; yOf: (p: number) => number | null; onPick: () => void }) {
  const bars = (api.current?.bars ?? []) as Bar[];
  if (bars.length < 2) return null;
  const step = bars[1].time - bars[0].time;
  const W = api.current?.chart?.timeScale().width?.() ?? 0;
  const groups = new Map<string, { bar: Bar; side: "buy" | "sell"; n: number }>();
  for (const t of trades) {
    if (t.time < bars[0].time || t.time > bars[bars.length - 1].time + step) continue;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t.time) lo = m; else hi = m - 1; }
    const key = `${lo}:${t.side}`;
    const g = groups.get(key) ?? { bar: bars[lo], side: t.side, n: 0 };
    g.n++;
    groups.set(key, g);
  }
  return (
    <div className="pointer-events-none absolute inset-0 z-[7] overflow-hidden">
      {[...groups.values()].map((g) => {
        const x = xOf(g.bar.time), y = g.side === "buy" ? yOf(g.bar.low) : yOf(g.bar.high);
        if (x == null || y == null || x < 0 || (W && x > W)) return null;
        return (
          <button key={`${g.bar.time}:${g.side}`} onClick={onPick} title={g.side === "buy" ? "Dev bought" : "Dev sold"}
            className={`pointer-events-auto absolute flex h-[20px] -translate-x-1/2 items-center gap-0.5 rounded-full border-2 bg-[#f5c542] px-1.5 text-[9px] font-black text-black ${g.side === "buy" ? "border-[#22c55e]" : "border-[#ef4444]"}`}
            style={{ left: x, top: g.side === "buy" ? y + 30 : y - 50 }}>
            DEV{g.n > 1 && <span>×{g.n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Liste de l'activité du dev : achat ou vente, montant en $, jetons et capitalisation du moment, date, lien vers la transaction. */
function DevSheet({ dev, bars, mcapPerPrice, onClose }: { dev: DevData; bars: Bar[]; mcapPerPrice: number | null; onClose: () => void }) {
  const { tr } = useT();
  const priceAt = (t: number) => {
    if (!bars.length) return null;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; }
    return t >= bars[0].time ? bars[lo].close : null;
  };
  const short = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(0));
  const list = [...dev.trades].sort((a, b) => b.time - a.time);
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 md:items-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className="flex max-h-[80vh] w-full max-w-md flex-col rounded-t-[28px] border-t border-border bg-background pt-3 md:rounded-[28px] md:border">
        <div className="relative mb-2 flex items-center justify-center px-4">
          <span className="text-[17px] font-bold">{tr("Dev activity")}</span>
          <button onClick={onClose} aria-label={tr("Close")} className="absolute right-3 flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
        </div>
        <a href={`/profile/${dev.dev}`} className="num mx-4 mb-2 truncate text-center text-[12px] text-muted-foreground">{dev.dev.slice(0, 6)}…{dev.dev.slice(-6)}{dev.hold != null ? ` · ${tr("holds")} ${dev.hold}%` : ""}</a>
        <div className="flex-1 divide-y divide-border overflow-y-auto px-4 pb-6">
          {list.map((t) => {
            const p = priceAt(t.time);
            const usd = t.usd ?? (p ? t.tokens * p : null);
            const mc = p && mcapPerPrice ? p * mcapPerPrice : null;
            return (
              <a key={t.sig} href={`https://solscan.io/tx/${t.sig}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#f5c542] text-[10px] font-black text-black">DEV</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold">{tr("Dev")}</span>
                  <span className="block text-[12px] text-muted-foreground">{new Date(t.time * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                </span>
                <span className="text-right">
                  <span className="num block text-[14px] font-bold"><span className={`mr-1.5 rounded-md px-1.5 py-0.5 text-[11px] ${t.side === "buy" ? "bg-up/15 text-up" : "bg-down/15 text-down"}`}>{t.side === "buy" ? tr("Bought") : tr("Sold")}</span>{usd != null ? `$${usd >= 1000 ? short(usd) : usd.toFixed(2)}` : t.sol != null ? `${t.sol.toFixed(2)} SOL` : ""}</span>
                  <span className="num block text-[12px] text-muted-foreground">{short(t.tokens)}{mc ? ` ${tr("at")} $${short(mc)} MC` : ""}</span>
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Bulles des membres d'OM sur les bougies : achat sous la bougie, vente au-dessus (3 au plus par bougie). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function OmBubbles({ trades, api, xOf, yOf, onPick }: { onPick: (wallet: string) => void; trades: { wallet: string; name: string; username: string | null; avatar: string | null; side: "buy" | "sell"; usd: number | null; time: number; tx: string }[]; api: React.MutableRefObject<any>; xOf: (t: number) => number | null; yOf: (p: number) => number | null }) {
  const bars = (api.current?.bars ?? []) as Bar[];
  if (bars.length < 2) return null;
  const step = bars[1].time - bars[0].time;
  const W = api.current?.chart?.timeScale().width?.() ?? 0;
  // Regroupe par bougie et par côté
  const groups = new Map<string, { bar: Bar; side: "buy" | "sell"; list: typeof trades }>();
  for (const t of trades) {
    if (t.time < bars[0].time || t.time > bars[bars.length - 1].time + step) continue;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t.time) lo = m; else hi = m - 1; }
    const key = `${lo}:${t.side}`;
    const g = groups.get(key) ?? { bar: bars[lo], side: t.side, list: [] };
    g.list.push(t);
    groups.set(key, g);
  }
  const usd = (n: number | null) => (n == null ? "" : n >= 1000 ? `$${(n / 1000).toFixed(1)}K` : `$${n.toFixed(0)}`);
  return (
    <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
      {[...groups.values()].map((g) => {
        const x = xOf(g.bar.time);
        const y = g.side === "buy" ? yOf(g.bar.low) : yOf(g.bar.high);
        if (x == null || y == null || x < 0 || (W && x > W)) return null;
        const shown = g.list.slice(0, 3);
        return (
          <div key={`${g.bar.time}:${g.side}`} className="absolute flex -translate-x-1/2 items-center" style={{ left: x, top: g.side === "buy" ? y + 6 : y - 28 }}>
            {shown.map((t, i) => (
              <a key={t.tx} href={`/profile/${t.wallet}`} onClick={(e) => { e.preventDefault(); onPick(t.wallet); }} title={`${t.name} · ${t.side === "buy" ? "Buy" : "Sell"} ${usd(t.usd)}`}
                className={`pointer-events-auto relative block size-[22px] overflow-hidden rounded-full bg-muted ring-2 ${t.side === "buy" ? "ring-[#22c55e]" : "ring-[#ef4444]"}`} style={{ marginLeft: i ? -7 : 0, zIndex: 3 - i }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.avatar ? <img src={thumb(t.avatar, 64)} alt="" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-[10px] font-bold">{t.name.slice(0, 1).toUpperCase()}</span>}
              </a>
            ))}
            {g.list.length > 3 && <span className="num ml-0.5 rounded-full bg-background/90 px-1 text-[10px] font-bold">+{g.list.length - 3}</span>}
          </div>
        );
      })}
    </div>
  );
}

function IndHelp({ k, x, y, onClose }: { k: Overlay | Sub; x: number; y: number; onClose: () => void }) {
  const { tr } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const t = setTimeout(() => document.addEventListener("pointerdown", off), 0);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", onClose, { passive: true });
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", onClose); };
  }, [onClose]);
  const [name, text] = IND_HELP[k];
  const w = Math.min(290, window.innerWidth - 24);
  const left = Math.max(12, Math.min(window.innerWidth - w - 12, x - w / 2));
  return (
    <div ref={ref} role="dialog" aria-label={tr(name)} style={{ left, bottom: window.innerHeight - y + 8, width: w }}
      className="fixed z-[130] rounded-2xl border border-border bg-background p-3.5 shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-bold text-foreground"><span className="mr-1.5 rounded-md bg-muted px-1.5 py-0.5 text-[11px]">{k}</span>{tr(name)}</p>
        <button type="button" onClick={onClose} aria-label={tr("Close")} className="-mr-1 -mt-1 flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">{tr(text)}</p>
    </div>
  );
}
