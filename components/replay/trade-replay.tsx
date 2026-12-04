"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Replay vidéo des trades d'un membre d'OM sur un token (comme les replays de pump.fun) :
 * intro avec Omero, bougies qui avancent, achats et ventes qui éclatent sur le graphique, ses posts qui s'affichent
 * en bulles, PnL en direct, explosion du gain, puis la carte « TARGET ACQUIRED ».
 * Tout est dessiné sur un canvas : on peut le télécharger en vidéo (enregistré dans le navigateur, rien n'est envoyé).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Pause, Play, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";

type Bar = { time: number; open: number; high: number; low: number; close: number };
type Trade = { side: "buy" | "sell"; usd: number; time: number };
type Post = { time: number; text: string };
type Data = { trader: { wallet: string; name: string; avatar: string }; trades: Trade[]; posts: Post[] };
export type ReplayInput = { mint: string; pool: string; network?: string; symbol: string; name?: string; logo?: string | null; mcapPerPrice?: number | null; wallet: string };

const W = 720, H = 1280;
const GREEN = "#22e57a", RED = "#ff3b5c", GOLD = "#f5c542";
const TFS: [string, number, number][] = [["minute", 1, 60], ["minute", 5, 300], ["minute", 15, 900], ["hour", 1, 3600], ["hour", 4, 14400], ["day", 1, 86400]];

async function loadBars(net: string, pool: string, from: number, to: number): Promise<Bar[]> {
  // Le plus petit intervalle qui couvre toute la période en 300 bougies au plus
  const span = Math.max(60, to - from);
  const [unit, agg, sec] = TFS.find((t) => span / t[2] <= 280) ?? TFS[TFS.length - 1];
  const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/${unit}?aggregate=${agg}&limit=300&before_timestamp=${to + sec}&currency=usd`);
  if (!r.ok) return [];
  const j = (await r.json()) as { data?: { attributes?: { ohlcv_list?: number[][] } } };
  const list = (j.data?.attributes?.ohlcv_list ?? []).map((c) => ({ time: c[0], open: c[1], high: c[2], low: c[3], close: c[4] })).filter((b) => b.close > 0).sort((a, b) => a.time - b.time);
  return list.filter((b, i) => (i === 0 || b.time !== list[i - 1].time) && b.time >= from - sec * 6);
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
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const back = (t: number) => { const c = 1.7; const x = Math.min(1, Math.max(0, t)) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };

type Scene = {
  bars: Bar[]; startIdx: number; endIdx: number;
  marks: { idx: number; side: "buy" | "sell"; usd: number; price: number; mult: number | null }[];
  posts: { idx: number; text: string }[];
  /** PnL en direct à chaque bougie, investi cumulé */
  pnl: number[]; invested: number[];
  final: { pnl: number; pct: number; invested: number; mcap: number | null };
  t: { intro: number; chart: number; boom: number; end: number; total: number };
};

export function buildScene(bars: Bar[], data: Data, mcapPerPrice: number | null): Scene | null {
  if (bars.length < 3) return null;
  const idxOf = (t: number) => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; } return lo; };
  const trades = data.trades.filter((t) => t.time >= bars[0].time);
  if (!trades.length) return null;
  const first = idxOf(trades[0].time), last = idxOf(trades[trades.length - 1].time);
  const startIdx = Math.max(0, first - 8);
  const endIdx = Math.min(bars.length - 1, Math.max(last + 6, bars.length - 1));
  // Position : jetons = $ / prix de la bougie (approché, comme le graphique)
  let tokens = 0, cost = 0, realized = 0, investedSum = 0;
  const marks: Scene["marks"] = [];
  const byIdx = new Map<number, Trade[]>();
  for (const t of trades) { const i = idxOf(t.time); byIdx.set(i, [...(byIdx.get(i) ?? []), t]); }
  const pnl: number[] = [], invested: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const p = bars[i].close;
    for (const t of byIdx.get(i) ?? []) {
      if (t.side === "buy") { tokens += t.usd / p; cost += t.usd; investedSum += t.usd; marks.push({ idx: i, side: "buy", usd: t.usd, price: p, mult: null }); }
      else {
        const sold = Math.min(tokens, t.usd / p);
        const avg = tokens > 0 ? cost / tokens : 0;
        realized += t.usd - avg * sold;
        cost -= avg * sold; tokens -= sold;
        marks.push({ idx: i, side: "sell", usd: t.usd, price: p, mult: avg > 0 ? p / (avg) : null });
      }
    }
    pnl.push(realized + tokens * p - cost);
    invested.push(investedSum);
  }
  const fp = pnl[endIdx], inv = invested[endIdx] || 1;
  const posts = data.posts.filter((p) => p.time >= bars[startIdx].time - 3600).map((p) => ({ idx: Math.max(startIdx, idxOf(p.time)), text: p.text })).slice(0, 4);
  const chart = Math.min(10, Math.max(4.5, (endIdx - startIdx) * 0.11)) + posts.length * 1.2;
  const intro = 1.9, boom = 1.7, end = 3.4;
  return {
    bars, startIdx, endIdx, marks, posts, pnl, invested,
    final: { pnl: fp, pct: (fp / inv) * 100, invested: investedSum, mcap: mcapPerPrice ? bars[endIdx].close * mcapPerPrice : null },
    t: { intro, chart, boom, end, total: intro + chart + boom + end },
  };
}

type Imgs = { logo: HTMLImageElement | null; avatar: HTMLImageElement | null; mascot: HTMLImageElement | null };

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function circleImg(c: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, r: number, letter: string) {
  c.save(); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.closePath(); c.clip();
  if (img) c.drawImage(img, x - r, y - r, r * 2, r * 2);
  else { c.fillStyle = "#1f2a24"; c.fillRect(x - r, y - r, r * 2, r * 2); c.fillStyle = "#fff"; c.font = `700 ${r}px Geist, system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(letter.slice(0, 1).toUpperCase(), x, y + 1); }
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
function bg(c: CanvasRenderingContext2D) {
  c.fillStyle = "#040706"; c.fillRect(0, 0, W, H);
  c.fillStyle = "rgba(34,229,122,0.07)";
  for (let y = 20; y < H; y += 30) for (let x = 20; x < W; x += 30) c.fillRect(x, y, 2, 2);
}
function glowText(c: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, blur: number) {
  c.save(); c.shadowColor = color; c.shadowBlur = blur; c.fillStyle = color; c.fillText(text, x, y); c.restore(); c.fillText(text, x, y);
}

type Labels = { title: string; livePnl: string; invested: string; buy: string; sell: string; callout: string; acquired: string; missed: string; profit: string; mcap: string; investedLow: string };

export function draw(c: CanvasRenderingContext2D, s: Scene, now: number, imgs: Imgs, d: Data, input: ReplayInput, L: Labels) {
  const F = "Geist, system-ui, sans-serif";
  const sym = `$${input.symbol}`;
  const up = s.final.pnl >= 0;
  const accent = up ? GREEN : RED;
  c.textBaseline = "alphabetic";

  // ── Intro : Omero et le titre qui s'écrit ──
  if (now < s.t.intro) {
    const k = now / s.t.intro;
    c.fillStyle = "#020403"; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W / 2, H * 0.55, 40, W / 2, H * 0.55, 620);
    g.addColorStop(0, "rgba(34,229,122,0.28)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (imgs.mascot) {
      const sc = 0.9 + 0.12 * ease(k);
      const iw = 560 * sc, ih = (imgs.mascot.height / imgs.mascot.width) * iw;
      c.globalAlpha = ease(k * 2);
      c.drawImage(imgs.mascot, W / 2 - iw / 2, H * 0.92 - ih, iw, ih);
      c.globalAlpha = 1;
    }
    // Titre : lettres qui « décodent » une à une
    const full = L.title.toUpperCase();
    const shown = Math.floor(ease(k * 1.4) * full.length);
    const glyphs = "#$%&@*X0189";
    let txt = full.slice(0, shown);
    for (let i = shown; i < full.length; i++) txt += full[i] === " " ? " " : glyphs[(Math.floor(now * 20) + i * 7) % glyphs.length];
    c.font = `900 92px ${F}`; c.textAlign = "center"; c.fillStyle = "#fff";
    const lines = txt.split(" ");
    lines.forEach((l, i) => glowText(c, l, W / 2, 300 + i * 96, "#ffffff", 26));
    c.font = `700 40px ${F}`; c.fillStyle = GREEN;
    c.globalAlpha = ease((k - 0.4) * 2.5); c.fillText(sym, W / 2, 300 + lines.length * 96 + 20); c.globalAlpha = 1;
    // Flash blanc à la fin
    if (k > 0.86) { c.fillStyle = `rgba(255,255,255,${(k - 0.86) / 0.14 * 0.8})`; c.fillRect(0, 0, W, H); }
    return;
  }

  const tc = now - s.t.intro;
  const n = s.endIdx - s.startIdx;
  // Tête de lecture (index de bougie, à virgule) ; chaque post ajoute du temps pour qu'on puisse le lire
  const head = Math.min(s.endIdx + 0.999, s.startIdx + (tc / s.t.chart) * (n + 1));
  const hi = Math.floor(head), frac = head - hi;

  // ── Graphique ──
  if (tc < s.t.chart + 0.4) {
    bg(c);
    // Secousse après chaque trade
    const lastMark = [...s.marks].reverse().find((m) => m.idx <= hi);
    const since = lastMark ? (head - lastMark.idx) : 9;
    const shake = since < 0.6 ? (1 - since / 0.6) * 9 : 0;
    c.save(); c.translate(Math.sin(now * 90) * shake, Math.cos(now * 70) * shake);

    const V = 34;
    const from = Math.max(s.startIdx, hi - V + 1);
    const vis = s.bars.slice(from, hi + 1);
    let lo = Infinity, hiP = -Infinity;
    for (const b of vis) { lo = Math.min(lo, b.low); hiP = Math.max(hiP, b.high); }
    const pad = (hiP - lo) * 0.12 || hiP * 0.05;
    lo -= pad; hiP += pad;
    const X0 = 40, X1 = 640, Y0 = 300, Y1 = 1040;
    const cw = (X1 - X0) / V;
    const xOf = (i: number) => X0 + (i - from + 0.5) * cw;
    const yOf = (p: number) => Y1 - ((p - lo) / (hiP - lo)) * (Y1 - Y0);
    vis.forEach((b, j) => {
      const i = from + j;
      const isHead = i === hi;
      const close = isHead ? b.open + (b.close - b.open) * ease(frac * 1.3) : b.close;
      const col = close >= b.open ? GREEN : RED;
      const x = xOf(i);
      c.strokeStyle = col; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(x, yOf(isHead ? Math.max(b.open, close) + (b.high - Math.max(b.open, b.close)) * frac : b.high)); c.lineTo(x, yOf(isHead ? Math.min(b.open, close) - (Math.min(b.open, b.close) - b.low) * frac : b.low)); c.stroke();
      const y1 = yOf(Math.max(b.open, close)), y2 = yOf(Math.min(b.open, close));
      c.fillStyle = col;
      c.fillRect(x - cw * 0.34, y1, cw * 0.68, Math.max(3, y2 - y1));
    });
    // Ligne du prix courant
    const cur = s.bars[hi];
    const cy = yOf(cur.open + (cur.close - cur.open) * ease(frac * 1.3));
    c.setLineDash([6, 8]); c.strokeStyle = "rgba(255,255,255,0.25)"; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(X0, cy); c.lineTo(W - 20, cy); c.stroke(); c.setLineDash([]);

    // Achats et ventes
    for (const m of s.marks) {
      if (m.idx > hi || m.idx < from) continue;
      const age = head - m.idx;
      const pop = back(age / 0.35);
      const x = xOf(m.idx), y = yOf(m.price);
      const col = m.side === "buy" ? GREEN : RED;
      if (age < 0.8) { c.strokeStyle = col; c.globalAlpha = 1 - age / 0.8; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 18 + age * 70, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1; }
      c.save(); c.translate(x, y); c.scale(pop, pop);
      c.shadowColor = col; c.shadowBlur = 18;
      c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 17, 0, Math.PI * 2); c.stroke();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.fill();
      c.shadowBlur = 0;
      const label = m.side === "buy" ? L.buy : L.sell;
      c.font = `800 26px ${F}`;
      const lw = c.measureText(label).width + 34;
      const ly = m.side === "buy" ? 34 : -34 - 46;
      roundRect(c, -lw / 2, ly, lw, 46, 23); c.fillStyle = "rgba(4,7,6,0.92)"; c.fill(); c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 2; c.stroke();
      c.fillStyle = "#fff"; c.textAlign = "center"; c.fillText(label, 0, ly + 32);
      if (m.side === "sell" && m.mult && m.mult >= 1.1) {
        c.font = `800 30px ${F}`; c.fillStyle = GREEN; c.textAlign = "left";
        glowText(c, `${m.mult.toFixed(1)}x`, 30, 10, GREEN, 14);
      }
      c.restore();
    }

    // Posts : bulle qui pointe sur la bougie du post
    for (const p of s.posts) {
      if (p.idx > hi) continue;
      const age = head - p.idx;
      const life = 2.2 * ((n + 1) / s.t.chart); // ~2,2 s
      if (age > life) continue;
      const a = Math.min(1, age / 0.25, (life - age) / 0.3);
      const bx = 60, bw = 600, by = 330;
      c.save(); c.globalAlpha = Math.max(0, a);
      c.font = `500 27px ${F}`;
      const lines = wrap(c, p.text, bw - 56, 4);
      const bh = 96 + lines.length * 36;
      const sc = 0.92 + 0.08 * back(age / 0.3);
      c.translate(W / 2, by + bh / 2); c.scale(sc, sc); c.translate(-W / 2, -(by + bh / 2));
      roundRect(c, bx, by, bw, bh, 26); c.fillStyle = "rgba(14,20,17,0.96)"; c.fill(); c.strokeStyle = "rgba(255,255,255,0.12)"; c.lineWidth = 2; c.stroke();
      circleImg(c, imgs.avatar, bx + 44, by + 46, 20, d.trader.name);
      c.font = `700 26px ${F}`; c.fillStyle = "#fff"; c.textAlign = "left";
      const nm = `@${d.trader.name}`.slice(0, 22);
      c.fillText(nm, bx + 76, by + 55);
      const tx = bx + 86 + c.measureText(nm).width;
      c.font = `800 17px ${F}`;
      const tw = c.measureText(L.callout.toUpperCase()).width + 20;
      roundRect(c, tx, by + 34, tw, 28, 8); c.fillStyle = "rgba(245,197,66,0.18)"; c.fill();
      c.fillStyle = GOLD; c.fillText(L.callout.toUpperCase(), tx + 10, by + 54);
      c.font = `500 27px ${F}`; c.fillStyle = "rgba(255,255,255,0.92)";
      lines.forEach((l, i) => c.fillText(l, bx + 28, by + 112 + i * 36));
      // Trait vers la bougie
      if (p.idx >= from) {
        c.strokeStyle = "rgba(255,255,255,0.3)"; c.setLineDash([5, 7]); c.lineWidth = 2;
        c.beginPath(); c.moveTo(Math.min(bx + bw - 40, Math.max(bx + 40, xOf(p.idx))), by + bh); c.lineTo(xOf(p.idx), yOf(s.bars[p.idx].close) - 22); c.stroke(); c.setLineDash([]);
      }
      c.restore();
    }
    c.restore();

    // En-tête : token et PnL en direct
    circleImg(c, imgs.logo, 66, 92, 26, input.symbol);
    c.font = `800 34px ${F}`; c.fillStyle = "#fff"; c.textAlign = "left"; c.fillText(sym, 104, 104);
    const live = s.pnl[hi];
    c.textAlign = "right";
    c.font = `700 18px ${F}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.livePnl.toUpperCase(), W - 40, 74);
    c.font = `900 52px ${F}`; glowText(c, money(live, true), W - 40, 128, live >= 0 ? GREEN : RED, 22);
    c.font = `700 16px ${F}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.invested.toUpperCase(), W - 40, 164);
    c.font = `800 28px ${F}`; c.fillStyle = "#fff"; c.fillText(money(s.invested[hi]), W - 40, 198);
    // Transition vers l'explosion
    if (tc > s.t.chart) { c.fillStyle = `rgba(255,255,255,${(tc - s.t.chart) / 0.4})`; c.fillRect(0, 0, W, H); }
    footer(c, imgs, d, F);
    return;
  }

  // ── Explosion du gain ──
  const tb = tc - s.t.chart - 0.4;
  if (tb < s.t.boom) {
    const k = tb / s.t.boom;
    c.fillStyle = "#020403"; c.fillRect(0, 0, W, H);
    c.save(); c.translate(W / 2, H * 0.45);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2 + i;
      const r0 = 60 + ease(k) * 120, r1 = r0 + 200 + (i % 5) * 60 * ease(k);
      c.strokeStyle = i % 3 ? accent : "#ffffff"; c.globalAlpha = (1 - k) * 0.7; c.lineWidth = 3 + (i % 3);
      c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
    }
    c.globalAlpha = 1;
    const g = c.createRadialGradient(0, 0, 10, 0, 0, 380);
    g.addColorStop(0, up ? "rgba(34,229,122,0.45)" : "rgba(255,59,92,0.45)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(-400, -400, 800, 800);
    const sc = back(k / 0.35);
    c.scale(sc, sc);
    c.textAlign = "center"; c.font = `900 118px ${F}`; c.fillStyle = "#fff";
    glowText(c, money(s.final.pnl, true), 0, 20, accent, 40);
    c.font = `800 52px ${F}`; c.fillStyle = accent;
    c.fillText(`${s.final.pct >= 0 ? "+" : ""}${s.final.pct.toFixed(0)}%`, 0, 96);
    c.restore();
    footer(c, imgs, d, F);
    return;
  }

  // ── Carte de fin ──
  const te = tb - s.t.boom;
  const k = Math.min(1, te / 0.6);
  bg(c);
  c.textAlign = "left";
  c.globalAlpha = ease(k);
  c.font = `900 64px ${F}`; c.fillStyle = "#fff";
  glowText(c, (up ? L.acquired : L.missed).toUpperCase(), 48, 150, "#ffffff", 16);
  circleImg(c, imgs.logo, 78, 226, 30, input.symbol);
  c.font = `800 32px ${F}`; c.fillStyle = "#fff"; c.fillText(input.name || input.symbol, 122, 222);
  c.font = `600 22px ${F}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(sym, 122, 252);
  c.font = `700 20px ${F}`; c.fillText(L.profit.toUpperCase(), 48, 330);
  c.font = `900 108px ${F}`;
  const pv = money(s.final.pnl, true);
  glowText(c, pv, 44, 430, accent, 30);
  const pw = c.measureText(pv).width;
  c.font = `800 26px ${F}`;
  const pct = `${s.final.pct >= 0 ? "▲" : "▼"} ${Math.abs(s.final.pct).toFixed(0)}%`;
  const bw = c.measureText(pct).width + 28;
  roundRect(c, 64 + pw, 384, bw, 44, 14); c.fillStyle = up ? "rgba(34,229,122,0.16)" : "rgba(255,59,92,0.16)"; c.fill();
  c.fillStyle = accent; c.fillText(pct, 78 + pw, 415);
  // Courbe de toute la période, tracée petit à petit
  const seg = s.bars.slice(s.startIdx, s.endIdx + 1);
  let lo = Infinity, hiP = -Infinity;
  for (const b of seg) { lo = Math.min(lo, b.close); hiP = Math.max(hiP, b.close); }
  const X0 = 40, X1 = 680, Y0 = 560, Y1 = 960;
  const xs = (j: number) => X0 + (j / Math.max(1, seg.length - 1)) * (X1 - X0);
  const ys = (p: number) => Y1 - ((p - lo) / ((hiP - lo) || 1)) * (Y1 - Y0);
  const drawn = Math.max(2, Math.floor(seg.length * ease(te / 1.4)));
  c.save(); c.shadowColor = accent; c.shadowBlur = 18; c.strokeStyle = accent; c.lineWidth = 5; c.lineJoin = "round";
  c.beginPath(); seg.slice(0, drawn).forEach((b, j) => (j ? c.lineTo(xs(j), ys(b.close)) : c.moveTo(xs(j), ys(b.close)))); c.stroke(); c.restore();
  for (const m of s.marks) {
    const j = m.idx - s.startIdx;
    if (j < 0 || j >= drawn) continue;
    c.fillStyle = "#040706"; c.strokeStyle = m.side === "buy" ? GREEN : RED; c.lineWidth = 3;
    c.beginPath(); c.arc(xs(j), ys(s.bars[m.idx].close), 9, 0, Math.PI * 2); c.fill(); c.stroke();
  }
  c.font = `800 30px ${F}`; c.fillStyle = "#fff"; c.fillText(money(s.final.invested), 48, 1060);
  c.font = `600 18px ${F}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.investedLow, 48, 1088);
  if (s.final.mcap) { c.font = `800 30px ${F}`; c.fillStyle = "#fff"; c.fillText(money(s.final.mcap), 300, 1060); c.font = `600 18px ${F}`; c.fillStyle = "rgba(255,255,255,0.5)"; c.fillText(L.mcap, 300, 1088); }
  c.globalAlpha = 1;
  footer(c, imgs, d, F);
}

function footer(c: CanvasRenderingContext2D, imgs: Imgs, d: Data, F: string) {
  c.fillStyle = "rgba(4,7,6,0.9)"; c.fillRect(0, H - 110, W, 110);
  circleImg(c, imgs.avatar, 66, H - 56, 24, d.trader.name);
  c.font = `800 28px ${F}`; c.fillStyle = "#fff"; c.textAlign = "left"; c.fillText(d.trader.name.slice(0, 20), 102, H - 46);
  c.textAlign = "right"; c.font = `800 28px ${F}`; c.fillText("omdot.fun", W - 40, H - 46);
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
        const from = d.trades[0].time;
        const to = Math.floor(Date.now() / 1000);
        const [bars, logo, avatar, mascot] = await Promise.all([
          loadBars(input.network ?? "solana", input.pool, from, to).catch(() => []),
          loadImg(input.logo), loadImg(d.trader.avatar), loadImg("/nft/omero-demo.png"),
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
