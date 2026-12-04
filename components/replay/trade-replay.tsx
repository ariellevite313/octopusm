"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Replay vidéo des trades d'un membre d'OM sur un token (comme les replays de pump.fun).
 * Rien n'est inventé : les bougies sont les vraies (GeckoTerminal, jusqu'à la bougie en cours), et chaque achat,
 * vente ou post est placé au vrai moment et au vrai prix d'exécution (montants réels des swaps faits sur OM).
 * La caméra suit la bougie en cours et ralentit sur chaque trade et chaque post pour qu'on les voie.
 * Intro avec Omero, PnL en direct calculé avec les vrais jetons, explosion du gain, puis « TARGET ACQUIRED ».
 * Tout est dessiné sur un canvas : on peut le télécharger en vidéo (enregistré dans le navigateur, rien n'est envoyé).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Pause, Play, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";

type Bar = { time: number; open: number; high: number; low: number; close: number };
type Trade = { side: "buy" | "sell"; usd: number; time: number; tokens?: number | null; price?: number | null };
type Post = { time: number; text: string };
type Data = { trader: { wallet: string; name: string; avatar: string }; trades: Trade[]; posts: Post[] };
export type ReplayInput = { mint: string; pool: string; network?: string; symbol: string; name?: string; logo?: string | null; mcapPerPrice?: number | null; wallet: string };

const W = 720, H = 1280;
const GREEN = "#19f07a", RED = "#ff2e4d", GOLD = "#f5c542";
const SANS = "Geist, system-ui, sans-serif";
const MONO = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
const TFS: [string, number, number][] = [["minute", 1, 60], ["minute", 5, 300], ["minute", 15, 900], ["hour", 1, 3600], ["hour", 4, 14400], ["day", 1, 86400]];

async function loadBars(net: string, pool: string, from: number, to: number): Promise<Bar[]> {
  // Le plus petit intervalle qui couvre toute la période (du 1er trade à maintenant) en 300 bougies au plus
  const span = Math.max(60, to - from);
  const [unit, agg, sec] = TFS.find((t) => span / t[2] <= 260) ?? TFS[TFS.length - 1];
  const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/${unit}?aggregate=${agg}&limit=300&before_timestamp=${to + sec}&currency=usd`);
  if (!r.ok) return [];
  const j = (await r.json()) as { data?: { attributes?: { ohlcv_list?: number[][] } } };
  const list = (j.data?.attributes?.ohlcv_list ?? []).map((c) => ({ time: c[0], open: c[1], high: c[2], low: c[3], close: c[4] })).filter((b) => b.close > 0).sort((a, b) => a.time - b.time);
  return list.filter((b, i) => (i === 0 || b.time !== list[i - 1].time) && b.time >= from - sec * 8);
}

/** Image sans « teinter » le canvas (sinon pas de téléchargement) : null si le site ne l'autorise pas. */
function loadImg(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((res) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
    setTimeout(() => res(null), 6000);
  });
}

const money = (v: number, sign = false) => {
  const a = Math.abs(v), s = v < 0 ? "-" : sign ? "+" : "";
  return `${s}$${a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(a >= 1e4 ? 1 : 2)}K` : a.toFixed(a >= 100 ? 0 : 2)}`;
};
const ago = (sec: number) => (sec >= 86400 ? `${Math.floor(sec / 86400)}d` : sec >= 3600 ? `${Math.floor(sec / 3600)}h` : `${Math.max(1, Math.floor(sec / 60))}m`);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const back = (t: number) => { const c = 1.7; const x = clamp01(t) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };

type Mark = { idx: number; at: number; side: "buy" | "sell"; usd: number; count: number; price: number; mult: number | null; big: boolean };
type Scene = {
  bars: Bar[]; startIdx: number; endIdx: number;
  marks: Mark[];
  posts: { idx: number; at: number; text: string }[];
  /** Début (en secondes de lecture) et durée de chaque bougie : on ralentit sur les trades et les posts */
  T: number[]; D: number[];
  pnl: number[]; invested: number[];
  final: { pnl: number; pct: number; invested: number; mcap: number | null };
  t: { intro: number; chart: number; boom: number; end: number; outro: number; total: number };
};

export function buildScene(bars: Bar[], data: Data, mcapPerPrice: number | null): Scene | null {
  if (bars.length < 3) return null;
  const step = bars[1].time - bars[0].time;
  const idxOf = (t: number) => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; } return lo; };
  const trades = data.trades.filter((t) => t.time >= bars[0].time - step);
  if (!trades.length) return null;
  const first = idxOf(trades[0].time);
  const startIdx = Math.max(0, first - 5);
  const endIdx = bars.length - 1; // jusqu'à la bougie en cours
  // Position avec les vrais jetons échangés (sinon $ / prix de la bougie)
  let tokens = 0, cost = 0, realized = 0, investedSum = 0;
  const byIdx = new Map<number, Trade[]>();
  for (const t of trades) { const i = idxOf(t.time); byIdx.set(i, [...(byIdx.get(i) ?? []), t]); }
  const pnl: number[] = [], invested: number[] = [];
  const raw: Mark[] = [];
  for (let i = 0; i < bars.length; i++) {
    const list = byIdx.get(i) ?? [];
    for (const side of ["buy", "sell"] as const) {
      const ts = list.filter((t) => t.side === side);
      if (!ts.length) continue;
      let usd = 0, tk = 0, multSum = 0;
      for (const t of ts) {
        const price = t.price && t.price > 0 ? t.price : bars[i].close;
        const q = t.tokens && t.tokens > 0 ? t.tokens : t.usd / price;
        usd += t.usd; tk += q;
        if (side === "buy") { tokens += q; cost += t.usd; investedSum += t.usd; }
        else {
          const sold = Math.min(tokens, q);
          const avg = tokens > 0 ? cost / tokens : 0;
          realized += t.usd - avg * sold;
          cost -= avg * sold; tokens -= sold;
          multSum = avg > 0 ? price / avg : 0;
        }
      }
      const at = ts.reduce((s, t) => s + t.time, 0) / ts.length;
      raw.push({ idx: i, at: Math.min(0.95, Math.max(0.05, (at - bars[i].time) / step)), side, usd, count: ts.length, price: usd / tk, mult: side === "sell" && multSum > 0 ? multSum : null, big: false });
    }
    pnl.push(realized + tokens * bars[i].close - cost);
    invested.push(investedSum);
  }
  // Les gros achats (au moins un quart de tout l'investi) ont la cible
  for (const m of raw) m.big = m.side === "buy" && m.usd >= investedSum * 0.25;
  const posts = data.posts.filter((p) => p.time >= bars[startIdx].time - step).map((p) => ({ idx: Math.max(startIdx, idxOf(p.time)), at: 0.5, text: p.text })).slice(0, 4);
  // Durée de chaque bougie à l'écran
  const n = endIdx - startIdx + 1;
  const base = Math.min(0.16, Math.max(0.025, 6 / n));
  const T: number[] = [], D: number[] = [];
  let acc = 0;
  for (let i = 0; i < bars.length; i++) {
    const has = i >= startIdx ? raw.filter((m) => m.idx === i).length : 0;
    const dur = i < startIdx ? 0 : base + has * 0.85 + (posts.some((p) => p.idx === i) ? 2.4 : 0);
    T.push(acc); D.push(dur); acc += dur;
  }
  const fp = pnl[endIdx], inv = investedSum || 1;
  const intro = 2.2, boom = 1.7, end = 3.4, outro = 1.8;
  return {
    bars, startIdx, endIdx, marks: raw, posts, T, D, pnl, invested,
    final: { pnl: fp, pct: (fp / inv) * 100, invested: investedSum, mcap: mcapPerPrice ? bars[endIdx].close * mcapPerPrice : null },
    t: { intro, chart: acc, boom, end, outro, total: intro + acc + 0.4 + boom + end + outro },
  };
}

type Imgs = { logo: HTMLImageElement | null; avatar: HTMLImageElement | null; mascot: HTMLImageElement | null };

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function circleImg(c: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, r: number, letter: string) {
  c.save(); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.closePath(); c.clip();
  if (img) c.drawImage(img, x - r, y - r, r * 2, r * 2);
  else { c.fillStyle = "#1f2a24"; c.fillRect(x - r, y - r, r * 2, r * 2); c.fillStyle = "#fff"; c.font = `700 ${r}px ${SANS}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(letter.slice(0, 1).toUpperCase(), x, y + 1); c.textBaseline = "alphabetic"; }
  c.restore();
}
function wrap(c: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(" "), lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (c.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; if (lines.length === maxLines) break; } else cur = next;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "…");
  return lines;
}
function bg(c: CanvasRenderingContext2D, ox = 0) {
  c.fillStyle = "#030605"; c.fillRect(0, 0, W, H);
  c.fillStyle = "rgba(25,240,122,0.08)";
  const off = ((ox % 30) + 30) % 30;
  for (let y = 18; y < H; y += 30) for (let x = 18 - off; x < W; x += 30) c.fillRect(x, y, 2, 2);
}
function glowText(c: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, blur: number) {
  c.save(); c.shadowColor = color; c.shadowBlur = blur; c.fillStyle = color; c.fillText(text, x, y); c.restore(); c.fillStyle = color; c.fillText(text, x, y);
}
/** Texte espacé lettre par lettre (comme « B U Y ») */
function spaced(c: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  const ws = [...text].map((ch) => c.measureText(ch).width);
  const total = ws.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
  let cx = x - total / 2;
  const al = c.textAlign; c.textAlign = "left";
  [...text].forEach((ch, i) => { c.fillText(ch, cx, y); cx += ws[i] + gap; });
  c.textAlign = al;
  return total;
}
function pill(c: CanvasRenderingContext2D, text: string, x: number, y: number) {
  c.font = `700 26px ${MONO}`;
  const w = [...text].reduce((s, ch) => s + c.measureText(ch).width, 0) + 6 * (text.length - 1) + 40;
  roundRect(c, x - w / 2, y, w, 50, 25); c.fillStyle = "rgba(10,16,13,0.95)"; c.fill(); c.strokeStyle = "rgba(255,255,255,0.32)"; c.lineWidth = 2; c.stroke();
  c.fillStyle = "#fff"; spaced(c, text, x, y + 34, 6);
}
/** Plein écran avec Omero (intro et fin) */
function mascotScreen(c: CanvasRenderingContext2D, img: HTMLImageElement | null, k: number, title: string, sub: string, now: number) {
  c.fillStyle = "#050302"; c.fillRect(0, 0, W, H);
  if (img) {
    const sc = 1.02 + 0.08 * ease(k);
    const ih = H * sc, iw = (img.width / img.height) * ih;
    c.globalAlpha = ease(k * 2.2);
    c.drawImage(img, W / 2 - iw / 2 + 40, H / 2 - ih / 2, iw, ih);
    c.globalAlpha = 1;
  }
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(0,0,0,0.55)"); g.addColorStop(0.35, "rgba(0,0,0,0)"); g.addColorStop(0.8, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.7)");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // Titre qui se « décode » lettre par lettre
  const full = title.toUpperCase();
  const shown = Math.floor(ease(k * 1.5) * full.length);
  const glyphs = "#$%&@*X0189H8W";
  let txt = full.slice(0, shown);
  for (let i = shown; i < full.length; i++) txt += full[i] === " " ? " " : glyphs[(Math.floor(now * 18) + i * 7) % glyphs.length];
  c.font = `900 96px ${MONO}`; c.textAlign = "center";
  txt.split(" ").forEach((l, i) => glowText(c, l, W / 2, 230 + i * 100, "#ffffff", 22));
  c.font = `700 38px ${MONO}`; c.globalAlpha = ease((k - 0.45) * 3);
  glowText(c, sub, W / 2, 230 + txt.split(" ").length * 100 + 10, "#ff9a3c", 18);
  c.globalAlpha = 1;
}

type Labels = { title: string; livePnl: string; invested: string; buy: string; sell: string; callout: string; acquired: string; missed: string; profit: string; mcap: string; investedLow: string };

export function draw(c: CanvasRenderingContext2D, s: Scene, now: number, imgs: Imgs, d: Data, input: ReplayInput, L: Labels) {
  const sym = `$${input.symbol}`;
  const up = s.final.pnl >= 0;
  const accent = up ? GREEN : RED;
  c.textBaseline = "alphabetic";

  // ── Intro : Omero et le titre ──
  if (now < s.t.intro) {
    const k = now / s.t.intro;
    mascotScreen(c, imgs.mascot, k, L.title, sym, now);
    if (k > 0.85) { c.fillStyle = `rgba(200,255,220,${((k - 0.85) / 0.15) * 0.9})`; c.fillRect(0, 0, W, H); }
    return;
  }

  const tc = now - s.t.intro;
  // Tête de lecture : index de bougie (à virgule), d'après la durée donnée à chaque bougie
  let hi = s.startIdx;
  while (hi < s.endIdx && s.T[hi + 1] <= tc) hi++;
  const frac = s.D[hi] > 0 ? clamp01((tc - s.T[hi]) / s.D[hi]) : 1;
  const head = hi + frac;

  // ── Graphique : la caméra suit la bougie en cours ──
  if (tc < s.t.chart + 0.4) {
    const V = 9, SP = W / V, CW = SP * 0.56;
    const camX = W * 0.56 - (head - 0.5) * SP; // la bougie en cours reste vers le centre
    const xOf = (i: number) => camX + (i + 0.5) * SP;
    bg(c, -camX * 0.3);
    // Échelle de prix lissée (zoom de caméra) : fenêtre autour de la tête, interpolée entre deux bougies
    const range = (h: number) => {
      let lo = Infinity, hp = -Infinity;
      for (let i = Math.max(s.startIdx, h - 7); i <= Math.min(s.endIdx, h); i++) { lo = Math.min(lo, s.bars[i].low); hp = Math.max(hp, s.bars[i].high); }
      for (const m of s.marks) if (m.idx <= h && m.idx >= h - 7) { lo = Math.min(lo, m.price); hp = Math.max(hp, m.price); }
      const pad = (hp - lo) * 0.22 || hp * 0.05;
      return [lo - pad, hp + pad];
    };
    const [a0, b0] = range(hi), [a1, b1] = range(Math.min(s.endIdx, hi + 1));
    const ef = ease(frac);
    const lo = a0 + (a1 - a0) * ef * 0.5, hp = b0 + (b1 - b0) * ef * 0.5;
    const Y0 = 300, Y1 = 1060;
    const yOf = (p: number) => Y1 - ((p - lo) / ((hp - lo) || 1)) * (Y1 - Y0);

    // Secousse quand un trade éclate
    const lastM = [...s.marks].reverse().find((m) => m.idx + m.at <= head);
    const since = lastM ? tc - (s.T[lastM.idx] + s.D[lastM.idx] * lastM.at) : 9;
    const shake = since >= 0 && since < 0.35 ? (1 - since / 0.35) * 10 : 0;
    c.save(); c.translate(Math.sin(now * 95) * shake, Math.cos(now * 77) * shake);

    for (let i = Math.max(s.startIdx, hi - V); i <= hi; i++) {
      const b = s.bars[i];
      const isHead = i === hi;
      const g = isHead ? ease(frac * 1.2) : 1;
      const close = b.open + (b.close - b.open) * g;
      const high = Math.max(b.open, close) + (b.high - Math.max(b.open, b.close)) * g;
      const low = Math.min(b.open, close) - (Math.min(b.open, b.close) - b.low) * g;
      const col = close >= b.open ? GREEN : RED;
      const x = xOf(i);
      if (x < -SP || x > W + SP) continue;
      c.strokeStyle = col; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x, yOf(high)); c.lineTo(x, yOf(low)); c.stroke();
      const y1 = yOf(Math.max(b.open, close)), y2 = yOf(Math.min(b.open, close));
      if (isHead) { c.save(); c.shadowColor = col; c.shadowBlur = 22; }
      c.fillStyle = col; c.fillRect(x - CW / 2, y1, CW, Math.max(4, y2 - y1));
      if (isHead) c.restore();
    }
    // Âge de la bougie en cours
    c.font = `600 20px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.45)"; c.textAlign = "center";
    c.fillText(ago(Math.max(0, Date.now() / 1000 - s.bars[hi].time)), xOf(hi), 1110);

    // Achats et ventes : au vrai moment dans la bougie et au vrai prix
    for (const m of s.marks) {
      if (m.idx + m.at > head) continue;
      const age = tc - (s.T[m.idx] + s.D[m.idx] * m.at);
      const x = xOf(m.idx) + (m.at - 0.5) * CW * 0.6, y = yOf(m.price);
      if (x < -120 || x > W + 120) continue;
      const col = m.side === "buy" ? GREEN : RED;
      if (age < 0.6) { c.strokeStyle = col; c.globalAlpha = 1 - age / 0.6; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 18 + age * 110, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1; }
      c.save(); c.translate(x, y);
      if (m.big && age < 2.2) {
        // Cible qui se verrouille sur le gros achat, puis s'efface
        const lock = ease(age / 0.45);
        const R = 92 * (1.7 - 0.7 * lock);
        c.rotate((1 - lock) * 0.8);
        c.strokeStyle = col; c.lineWidth = 3; c.globalAlpha = (0.4 + 0.6 * lock) * Math.min(1, (2.2 - age) / 0.5);
        c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.stroke();
        for (let q = 0; q < 4; q++) { const an = q * Math.PI / 2 + Math.PI / 4; c.beginPath(); c.moveTo(Math.cos(an) * R * 0.55, Math.sin(an) * R * 0.55); c.lineTo(Math.cos(an) * R * 0.85, Math.sin(an) * R * 0.85); c.lineWidth = 5; c.stroke(); }
        c.rotate(-(1 - lock) * 0.8); c.globalAlpha = 1;
      }
      const pop = back(age / 0.3);
      c.scale(pop, pop);
      c.shadowColor = col; c.shadowBlur = 16;
      c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 17, 0, Math.PI * 2); c.stroke();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.fill();
      c.shadowBlur = 0;
      c.restore();
      const label = m.side === "buy" ? L.buy : L.sell;
      if (m.big && age < 2.2) pill(c, label, x, y + 22);
      else pill(c, label, x, m.side === "buy" ? y + 30 : y - 80);
      // Montant qui s'envole (et « ×N » si plusieurs trades dans la même bougie)
      if (age < 1.8) {
        const rise = ease(age / 0.6) * 46;
        c.globalAlpha = Math.min(1, (1.8 - age) / 0.5);
        c.font = `800 48px ${MONO}`; c.textAlign = "center";
        const txt = `${money(m.usd)}${m.count > 1 ? ` ×${m.count}` : ""}`;
        glowText(c, txt, x, (m.big ? y - 104 : y - 40) - rise, col, 20);
        c.globalAlpha = 1;
      }
      if (m.side === "sell" && m.mult && m.mult >= 1.1) {
        c.font = `800 34px ${MONO}`; c.textAlign = "left";
        glowText(c, `${m.mult.toFixed(1)}x`, x + 36, y - 92, GREEN, 14);
      }
    }

    // Posts : anneau doré sur la bougie et bulle « CALLOUT »
    for (const p of s.posts) {
      if (p.idx + p.at > head) continue;
      const age = tc - (s.T[p.idx] + s.D[p.idx] * p.at);
      const life = 2.6;
      if (age > life) continue;
      const a = Math.min(1, age / 0.2, (life - age) / 0.3);
      const rx = xOf(p.idx), ry = yOf(s.bars[p.idx].close);
      c.save(); c.globalAlpha = Math.max(0, a);
      c.strokeStyle = GOLD; c.lineWidth = 4; c.shadowColor = GOLD; c.shadowBlur = 14;
      c.beginPath(); c.arc(rx, ry, 16, 0, Math.PI * 2); c.stroke(); c.shadowBlur = 0;
      c.fillStyle = "#fff"; c.beginPath(); c.arc(rx, ry, 6, 0, Math.PI * 2); c.fill();
      c.font = `500 27px ${SANS}`;
      const lines = wrap(c, p.text, 520, 5);
      const bw = 580, bh = 96 + lines.length * 36;
      const bx = Math.min(W - bw - 20, Math.max(20, rx - bw / 2));
      const above = ry - 40 - bh > 240;
      const by = above ? ry - 40 - bh : ry + 40;
      const sc = 0.9 + 0.1 * back(age / 0.3);
      c.translate(rx, ry); c.scale(sc, sc); c.translate(-rx, -ry);
      roundRect(c, bx, by, bw, bh, 24); c.fillStyle = "rgba(16,21,18,0.97)"; c.fill(); c.strokeStyle = "rgba(255,255,255,0.14)"; c.lineWidth = 2; c.stroke();
      // Pointe vers l'anneau
      c.beginPath();
      if (above) { c.moveTo(rx - 14, by + bh - 1); c.lineTo(rx, by + bh + 16); c.lineTo(rx + 14, by + bh - 1); }
      else { c.moveTo(rx - 14, by + 1); c.lineTo(rx, by - 16); c.lineTo(rx + 14, by + 1); }
      c.fillStyle = "rgba(16,21,18,0.97)"; c.fill();
      circleImg(c, imgs.avatar, bx + 42, by + 46, 20, d.trader.name);
      c.font = `600 24px ${MONO}`; c.fillStyle = "#fff"; c.textAlign = "left";
      const nm = `@${d.trader.name}`.slice(0, 20);
      c.fillText(nm, bx + 74, by + 54);
      const tx = bx + 86 + c.measureText(nm).width;
      c.font = `800 16px ${MONO}`;
      const tw = c.measureText(L.callout.toUpperCase()).width + 22;
      roundRect(c, tx, by + 33, tw, 28, 8); c.fillStyle = GOLD; c.fill();
      c.fillStyle = "#1a1405"; c.fillText(L.callout.toUpperCase(), tx + 11, by + 53);
      c.font = `500 27px ${SANS}`; c.fillStyle = "rgba(255,255,255,0.94)";
      lines.forEach((l, i) => c.fillText(l, bx + 28, by + 110 + i * 36));
      c.restore();
    }
    c.restore();

    // En-tête : token et PnL en direct (vrais jetons × prix de la bougie)
    circleImg(c, imgs.logo, 62, 92, 24, input.symbol);
    c.font = `700 32px ${MONO}`; c.fillStyle = "#fff"; c.textAlign = "left"; c.fillText(sym, 98, 103);
    const live = s.pnl[hi];
    c.textAlign = "right";
    c.font = `600 17px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.livePnl.toUpperCase(), W - 36, 76);
    c.font = `800 50px ${MONO}`; glowText(c, money(live, true), W - 36, 128, live >= 0 ? GREEN : RED, 20);
    c.font = `600 15px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.invested.toUpperCase(), W - 36, 164);
    c.font = `700 28px ${MONO}`; c.fillStyle = "#fff"; c.fillText(money(s.invested[hi]), W - 36, 198);
    if (tc > s.t.chart) { c.fillStyle = `rgba(255,255,255,${(tc - s.t.chart) / 0.4})`; c.fillRect(0, 0, W, H); }
    footer(c, imgs, d);
    return;
  }

  // ── Explosion du gain ──
  const tb = tc - s.t.chart - 0.4;
  if (tb < s.t.boom) {
    const k = tb / s.t.boom;
    c.fillStyle = "#020403"; c.fillRect(0, 0, W, H);
    c.save(); c.translate(W / 2, H * 0.45);
    for (let i = 0; i < 48; i++) {
      const an = (i / 48) * Math.PI * 2 + i;
      const r0 = 60 + ease(k) * 120, r1 = r0 + 200 + (i % 5) * 60 * ease(k);
      c.strokeStyle = i % 3 ? accent : "#ffffff"; c.globalAlpha = (1 - k) * 0.7; c.lineWidth = 3 + (i % 3);
      c.beginPath(); c.moveTo(Math.cos(an) * r0, Math.sin(an) * r0); c.lineTo(Math.cos(an) * r1, Math.sin(an) * r1); c.stroke();
    }
    c.globalAlpha = 1;
    const g = c.createRadialGradient(0, 0, 10, 0, 0, 380);
    g.addColorStop(0, up ? "rgba(25,240,122,0.45)" : "rgba(255,46,77,0.45)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(-400, -400, 800, 800);
    const sc = back(k / 0.35);
    c.scale(sc, sc);
    c.textAlign = "center"; c.font = `800 104px ${MONO}`;
    glowText(c, money(s.final.pnl, true), 0, 20, accent, 40);
    c.font = `700 50px ${MONO}`;
    glowText(c, `${s.final.pct >= 0 ? "+" : ""}${s.final.pct.toFixed(0)}%`, 0, 96, accent, 16);
    c.restore();
    footer(c, imgs, d);
    return;
  }

  // ── Carte de fin ──
  const te = tb - s.t.boom;
  if (te < s.t.end) {
    const k = Math.min(1, te / 0.6);
    bg(c);
    c.textAlign = "left";
    c.globalAlpha = ease(k);
    c.font = `800 62px ${MONO}`;
    glowText(c, (up ? L.acquired : L.missed).toUpperCase(), 44, 150, "#ffffff", 14);
    circleImg(c, imgs.logo, 74, 226, 28, input.symbol);
    c.font = `700 30px ${SANS}`; c.fillStyle = "#fff"; c.fillText(input.name || input.symbol, 116, 222);
    c.font = `600 20px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(sym, 116, 252);
    c.font = `600 18px ${MONO}`; c.fillText(L.profit.toUpperCase(), 44, 330);
    c.font = `800 100px ${MONO}`;
    const pv = money(s.final.pnl, true);
    glowText(c, pv, 40, 428, accent, 28);
    const pw = c.measureText(pv).width;
    c.font = `700 24px ${MONO}`;
    const pct = `${s.final.pct >= 0 ? "▲" : "▼"} ${Math.abs(s.final.pct).toFixed(0)}%`;
    const bw = c.measureText(pct).width + 26;
    roundRect(c, 60 + pw, 384, bw, 42, 12); c.fillStyle = up ? "rgba(25,240,122,0.16)" : "rgba(255,46,77,0.16)"; c.fill();
    c.fillStyle = accent; c.fillText(pct, 73 + pw, 413);
    // Courbe de toute la période (vraies bougies), avec les trades
    const seg = s.bars.slice(s.startIdx, s.endIdx + 1);
    let lo = Infinity, hp = -Infinity;
    for (const b of seg) { lo = Math.min(lo, b.close); hp = Math.max(hp, b.close); }
    const X0 = 40, X1 = 640, Y0 = 560, Y1 = 960;
    const xs = (j: number) => X0 + (j / Math.max(1, seg.length - 1)) * (X1 - X0);
    const ys = (p: number) => Y1 - ((p - lo) / ((hp - lo) || 1)) * (Y1 - Y0);
    const drawn = Math.max(2, Math.floor(seg.length * ease(te / 1.4)));
    c.save(); c.shadowColor = accent; c.shadowBlur = 18; c.strokeStyle = accent; c.lineWidth = 5; c.lineJoin = "round";
    c.beginPath(); seg.slice(0, drawn).forEach((b, j) => (j ? c.lineTo(xs(j), ys(b.close)) : c.moveTo(xs(j), ys(b.close)))); c.stroke(); c.restore();
    if (drawn >= seg.length) { c.font = `600 16px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.6)"; c.textAlign = "left"; c.fillText("OPEN", X1 + 8, ys(seg[seg.length - 1].close) + 6); }
    for (const m of s.marks) {
      const j = m.idx - s.startIdx;
      if (j < 0 || j >= drawn) continue;
      c.fillStyle = "#030605"; c.strokeStyle = m.side === "buy" ? GREEN : RED; c.lineWidth = 3;
      c.beginPath(); c.arc(xs(j), ys(s.bars[m.idx].close), 9, 0, Math.PI * 2); c.fill(); c.stroke();
      c.font = `600 14px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.7)"; c.textAlign = "center";
      c.fillText(m.side === "buy" ? L.buy : L.sell, xs(j), ys(s.bars[m.idx].close) + 30);
    }
    c.textAlign = "left";
    c.font = `700 30px ${MONO}`; c.fillStyle = "#fff"; c.fillText(money(s.final.invested), 44, 1060);
    c.font = `600 17px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.investedLow, 44, 1088);
    if (s.final.mcap) { c.font = `700 30px ${MONO}`; c.fillStyle = "#fff"; c.fillText(money(s.final.mcap), 300, 1060); c.font = `600 17px ${MONO}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.mcap, 300, 1088); }
    c.globalAlpha = 1;
    footer(c, imgs, d);
    return;
  }

  // ── Fin : Omero et omdot.fun ──
  const to = te - s.t.end;
  mascotScreen(c, imgs.mascot, to / s.t.outro, "omdot.fun", sym, now);
  if (to < 0.25) { c.fillStyle = `rgba(200,255,220,${(1 - to / 0.25) * 0.8})`; c.fillRect(0, 0, W, H); }
}

function footer(c: CanvasRenderingContext2D, imgs: Imgs, d: Data) {
  c.fillStyle = "rgba(3,6,5,0.92)"; c.fillRect(0, H - 110, W, 110);
  circleImg(c, imgs.avatar, 62, H - 56, 22, d.trader.name);
  c.font = `700 26px ${MONO}`; c.fillStyle = "#fff"; c.textAlign = "left"; c.fillText(d.trader.name.slice(0, 20), 96, H - 47);
  c.textAlign = "right"; c.fillText("omdot.fun", W - 36, H - 47);
}

export function TradeReplay({ input: given, onClose }: { input: ReplayInput; onClose: () => void }) {
  const { tr } = useT();
  // Figé à l'ouverture : le parent peut se redessiner sans relancer le chargement
  const input = useRef(given).current;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"load" | "ok" | "empty">("load");
  const [playing, setPlaying] = useState(true);
  const [rec, setRec] = useState(false);
  const scene = useRef<{ s: Scene; d: Data; imgs: Imgs } | null>(null);
  const clock = useRef({ t: 0, last: 0 });
  const playRef = useRef(true);
  playRef.current = playing;

  const labels: Labels = {
    title: tr("Trade replay"), livePnl: tr("Live PnL"), invested: tr("Invested"), buy: tr("Buy").toUpperCase(), sell: tr("Sell").toUpperCase(),
    callout: tr("Callout"), acquired: tr("Target acquired"), missed: tr("Target missed"), profit: tr("Profit"), mcap: tr("Market cap"), investedLow: tr("Invested"),
  };
  const L = useRef(labels); L.current = labels;

  // Données : trades et posts d'OM, bougies GeckoTerminal, images
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const r = await fetch(`/api/replay?mint=${input.mint}&wallet=${input.wallet}&symbol=${encodeURIComponent(input.symbol)}`);
        const d = (await r.json()) as Data;
        if (!d.trades?.length || !input.pool) { if (!dead) setState("empty"); return; }
        // Police à chasse fixe des replays (Geist Mono, Google Fonts), chargée une fois
        if (!document.getElementById("om-replay-font")) {
          const l = document.createElement("link");
          l.id = "om-replay-font"; l.rel = "stylesheet";
          l.href = "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@500;600;700;800;900&display=swap";
          document.head.appendChild(l);
        }
        const fontReady = Promise.race([document.fonts?.load("800 48px 'Geist Mono'").catch(() => null), new Promise((r) => setTimeout(r, 2500))]);
        const from = d.trades[0].time;
        const to = Math.floor(Date.now() / 1000);
        const [bars, logo, avatar, mascot] = await Promise.all([
          loadBars(input.network ?? "solana", input.pool, from, to).catch(() => []),
          loadImg(input.logo), loadImg(d.trader.avatar), loadImg("/replay/omero-saber.jpg"), fontReady,
        ]);
        const s = buildScene(bars, d, input.mcapPerPrice ?? null);
        if (dead) return;
        if (!s) { setState("empty"); return; }
        scene.current = { s, d, imgs: { logo, avatar, mascot } };
        clock.current = { t: 0, last: performance.now() };
        setState("ok");
      } catch { if (!dead) setState("empty"); }
    })();
    return () => { dead = true; };
  }, [input]);

  // Boucle d'affichage
  useEffect(() => {
    if (state !== "ok") return;
    let raf = 0;
    const tick = (now: number) => {
      const sc = scene.current, cv = canvas.current;
      if (sc && cv) {
        const dt = Math.min(0.1, (now - clock.current.last) / 1000);
        clock.current.last = now;
        if (playRef.current) clock.current.t = Math.min(sc.s.t.total, clock.current.t + dt);
        const c = cv.getContext("2d");
        if (c) draw(c, sc.s, clock.current.t, sc.imgs, sc.d, input, L.current);
        if (clock.current.t >= sc.s.t.total && playRef.current && !rec) setPlaying(false);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state, input, rec]);

  const restart = useCallback(() => { clock.current = { t: 0, last: performance.now() }; setPlaying(true); }, []);
  const toggle = () => {
    const sc = scene.current;
    if (sc && clock.current.t >= sc.s.t.total) { restart(); return; }
    clock.current.last = performance.now();
    setPlaying((p) => !p);
  };

  /** Enregistre le replay depuis le début et le télécharge (dans le navigateur). */
  const download = async () => {
    const cv = canvas.current, sc = scene.current;
    if (!cv || !sc || rec) return;
    if (typeof MediaRecorder === "undefined" || !cv.captureStream) { toast.error(tr("Video download is not supported on this browser")); return; }
    const type = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) { toast.error(tr("Video download is not supported on this browser")); return; }
    try {
      const rc = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      rc.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise<void>((res) => { rc.onstop = () => res(); });
      setRec(true);
      restart();
      rc.start(250);
      await new Promise((r) => setTimeout(r, sc.s.t.total * 1000 + 400));
      rc.stop();
      await done;
      const blob = new Blob(chunks, { type: type.split(";")[0] });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `omdot-replay-${input.symbol}.${type.includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch { toast.error(tr("Could not save the video")); }
    setRec(false);
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center bg-black/90 p-3 backdrop-blur-sm" onClick={onClose}>
      <div className="relative flex h-full max-h-[100dvh] w-full max-w-[460px] flex-col items-center justify-center gap-3" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label={tr("Close")} className="absolute right-1 top-1 z-10 flex size-10 items-center justify-center rounded-full bg-white/10 text-white"><X className="size-5" /></button>
        <div className="relative aspect-[9/16] max-h-[calc(100dvh-110px)] w-full overflow-hidden rounded-[24px] bg-[#040706]">
          <canvas ref={canvas} width={W} height={H} className="size-full" />
          {state === "load" && <div className="absolute inset-0 flex items-center justify-center"><Mirage className="size-6 text-white" /></div>}
          {state === "empty" && <div className="absolute inset-0 flex items-center justify-center px-8 text-center text-[15px] font-semibold text-white/70">{tr("No trade to replay on this token yet")}</div>}
          {rec && <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[12px] font-bold text-white"><span className="size-2 animate-pulse rounded-full bg-[#ff3b5c]" />{tr("Recording")}</div>}
        </div>
        {state === "ok" && (
          <div className="flex items-center gap-3">
            <button onClick={restart} disabled={rec} aria-label={tr("Replay")} className="flex size-12 items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-40"><RotateCcw className="size-5" /></button>
            <button onClick={toggle} disabled={rec} aria-label={playing ? tr("Pause") : tr("Play")} className="flex size-14 items-center justify-center rounded-full bg-white text-black disabled:opacity-40">{playing ? <Pause className="size-6" /> : <Play className="size-6" />}</button>
            <button onClick={download} disabled={rec} aria-label={tr("Download")} className="flex size-12 items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-40">{rec ? <Mirage className="size-5" /> : <Download className="size-5" />}</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
