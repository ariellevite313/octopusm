"use client";

/**
 * Tableau plein écran des tokens sur ordinateur (comme GMGN) : âge, liquidité, capitalisation, transactions et volume
 * de la dernière heure, prix, variations 5 min / 1 h / 24 h, infos DexScreener et liens. Tri en touchant un en-tête.
 * La ligne secoue à chaque changement de prix (style Pump.fun). Échap ou le bouton ferme.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Globe, Minimize2, Send } from "lucide-react";
import { useT } from "@/lib/i18n";
import { logoFor, type TerminalToken } from "@/lib/terminal";
import { TradeFlash } from "@/components/shared/trade-flash";

type Key = "age" | "liq" | "mcap" | "buys" | "sells" | "vol" | "makers" | "price" | "c5m" | "c1h" | "c6h" | "c24h";
type Frame = "m5" | "h1" | "h6" | "h24";

const usd = (n: number | null | undefined, d = 1) => n == null ? "-" : n >= 1e9 ? `$${(n / 1e9).toFixed(d)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(d)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(d)}K` : `$${n.toFixed(2)}`;
const int = (n: number) => n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n);
function px(n: number | null): string {
  if (n == null) return "-";
  if (n >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 2 : 4 })}`;
  const z = Math.max(0, -Math.floor(Math.log10(n)) - 1);
  return z >= 4 ? `$0.0${String.fromCharCode(8320 + Math.min(z, 9))}${(n * 10 ** z).toFixed(4).slice(2, 6)}` : `$${n.toPrecision(3)}`;
}
function age(iso: string | null): string {
  if (!iso) return "-";
  const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}
function Pct({ v }: { v: number | null | undefined }) {
  if (v == null) return <span className="text-muted-foreground">-</span>;
  return <span className={v >= 0 ? "text-up" : "text-down"}>{v >= 0 ? "+" : ""}{Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}K` : v.toFixed(1)}%</span>;
}
/** Chiffres d'une période : ceux de GeckoTerminal, sinon ceux de la dernière heure ou des 24 h */
const fr = (t: TerminalToken, f: Frame) => t.frames?.[f] ?? (f === "h1" && t.txns1h ? { vol: t.volume1h ?? null, buys: t.txns1h.buys, sells: t.txns1h.sells, makers: null } : f === "h24" ? { vol: t.volume24h, buys: NaN, sells: NaN, makers: null } : null);
const val = (t: TerminalToken, k: Key, f: Frame): number => {
  const n = (x: number | null | undefined) => (x == null || Number.isNaN(x) ? -Infinity : x);
  switch (k) {
    case "age": return t.createdAt ? new Date(t.createdAt).getTime() : -Infinity;
    case "liq": return n(t.liquidity);
    case "mcap": return n(t.mcap);
    case "buys": return n(fr(t, f)?.buys);
    case "sells": return n(fr(t, f)?.sells);
    case "vol": return n(fr(t, f)?.vol);
    case "makers": return n(fr(t, f)?.makers);
    case "price": return n(t.price);
    case "c5m": return n(t.change5m);
    case "c1h": return n(t.change1h);
    case "c6h": return n(t.change6h);
    case "c24h": return n(t.change24h);
  }
};

export function TokenTable({ rows, active, onOpen, onClose, tabs, inline = false }: {
  rows: TerminalToken[]; active: string | null; onOpen: (t: TerminalToken) => void; onClose: () => void;
  /** Listes (Trending, Crypto, Stocks…) affichées en haut, comme dans le Terminal */
  tabs: { key: string; label: string; on: boolean; pick: () => void }[];
  /** Dans la page (la liste pousse le graphique) au lieu du plein écran */
  inline?: boolean;
}) {
  const { tr } = useT();
  const root = useRef<HTMLDivElement>(null);
  const [sort, setSort] = useState<{ k: Key; desc: boolean } | null>(null);
  const [frame, setFrame] = useState<Frame>("h24");

  // Plein écran : celui du navigateur quand c'est possible. Échap ferme dans les deux cas
  useEffect(() => {
    if (!inline) root.current?.requestFullscreen?.().catch(() => {});
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) onClose(); };
    const fs = () => { if (!document.fullscreenElement && !inline) onClose(); };
    window.addEventListener("keydown", k);
    document.addEventListener("fullscreenchange", fs);
    return () => { window.removeEventListener("keydown", k); document.removeEventListener("fullscreenchange", fs); if (!inline && document.fullscreenElement) void document.exitFullscreen(); };
  }, [onClose, inline]);

  const list = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((a, b) => (val(b, sort.k, frame) - val(a, sort.k, frame)) * (sort.desc ? 1 : -1));
  }, [rows, sort, frame]);

  const H = ({ k, children, right = true }: { k: Key; children: React.ReactNode; right?: boolean }) => (
    <th className={`whitespace-nowrap px-3 py-3 font-semibold ${right ? "text-right" : "text-left"}`}>
      <button onClick={() => setSort((s) => (s?.k === k ? (s.desc ? { k, desc: false } : null) : { k, desc: true }))}
        className={`inline-flex items-center gap-1 uppercase ${sort?.k === k ? "text-foreground" : "hover:text-foreground"}`}>
        {children}{sort?.k === k && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
      </button>
    </th>
  );
  const frames: [Frame, string][] = [["m5", "5M"], ["h1", "1H"], ["h6", "6H"], ["h24", "24H"]];

  return (
    <div ref={root} className={inline ? "flex h-full min-h-0 flex-col" : "fixed inset-0 z-[120] flex flex-col bg-background"}>
      <div className={`flex flex-wrap items-center gap-2 border-b border-border py-3 ${inline ? "px-1" : "px-5"}`}>
        <span className="mr-2 text-[18px] font-bold">{tr("Tokens")}</span>
        {tabs.map((t) => (
          <button key={t.key} onClick={t.pick} className={`h-9 rounded-xl px-3.5 text-[14px] font-semibold ${t.on ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{t.label}</button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" />
        <div className="flex rounded-xl bg-muted p-0.5">
          {frames.map(([f, label]) => (
            <button key={f} onClick={() => setFrame(f)} aria-pressed={frame === f} className={`h-8 rounded-[10px] px-2.5 text-[13px] font-bold ${frame === f ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
          ))}
        </div>
        <span className="num ml-auto text-[13px] text-muted-foreground">{list.length} tokens</span>
        <button onClick={onClose} title={tr(inline ? "Show the chart" : "Exit full screen")} aria-label={tr(inline ? "Show the chart" : "Exit full screen")} className="ml-2 flex size-9 items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-muted hover:text-foreground">
          <Minimize2 className="size-[18px]" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto [scrollbar-width:thin]">
        <table className="num w-full min-w-[1180px] border-collapse text-[14px]">
          <thead className="sticky top-0 z-10 bg-background text-[12px] text-muted-foreground">
            <tr className="border-b border-border">
              <th className="sticky left-0 z-10 bg-background px-3 py-3 text-left font-semibold uppercase">{tr("Token")}</th>
              <H k="price">{tr("Price")}</H>
              <H k="age">{tr("Age")}</H>
              <H k="buys">{tr("Buys")}</H>
              <H k="sells">{tr("Sells")}</H>
              <H k="vol">{tr("Volume")}</H>
              <H k="makers">{tr("Makers")}</H>
              <H k="c5m">5M</H>
              <H k="c1h">1H</H>
              <H k="c6h">6H</H>
              <H k="c24h">24H</H>
              <H k="liq">{tr("Liquidity")}</H>
              <H k="mcap">MCAP</H>
            </tr>
          </thead>
          <tbody>
            {list.map((t, i) => {
              const x = t.dex?.socials.find((s) => s.type === "twitter")?.url;
              const tg = t.dex?.socials.find((s) => s.type === "telegram")?.url;
              const logo = logoFor(t.mint, t.logo);
              const f = fr(t, frame);
              const on = t.mint === active;
              return (
                <tr key={`${t.chain ?? "solana"}:${t.mint}`} onClick={() => { if (!t.soon) onOpen(t); }}
                  className={`group cursor-pointer border-b border-border/60 transition-colors ${on ? "bg-muted" : "hover:bg-muted/40"}`}>
                  <td className={`sticky left-0 z-[1] px-3 py-2.5 ${on ? "bg-muted" : "bg-background group-hover:bg-muted/40"}`}>
                    <TradeFlash v={t.price} className="rounded-xl">
                      <div className="flex items-center gap-3">
                        <span className="w-7 shrink-0 text-right text-[12px] text-muted-foreground">#{i + 1}</span>
                        <span className="relative shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {logo ? <img src={logo} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="size-9 rounded-full bg-muted object-cover" /> : <span className="flex size-9 items-center justify-center rounded-full bg-muted text-[14px] font-bold">{t.symbol.slice(0, 1)}</span>}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={t.badge ?? `/chains/${t.chain ?? "solana"}.png`} alt="" className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full object-cover ring-2 ring-background" />
                        </span>
                        <div className="min-w-0">
                          <p className="flex max-w-[200px] items-center gap-1.5 truncate text-[15px] font-bold text-foreground">
                            <span className="truncate">{t.symbol}</span>
                            <span className="truncate text-[12px] font-normal text-muted-foreground">{t.name}</span>
                          </p>
                          <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
                            <span className="font-mono">{t.mint.slice(0, 4)}…{t.mint.slice(-4)}</span>
                            {x && <a href={x} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} aria-label="X" className="hover:text-foreground"><svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden><path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z" /></svg></a>}
                            {tg && <a href={tg} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} aria-label="Telegram" className="hover:text-foreground"><Send className="size-3.5" /></a>}
                            {t.dex?.website && <a href={t.dex.website} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} aria-label={tr("Website")} className="hover:text-foreground"><Globe className="size-3.5" /></a>}
                            {t.dex?.paid && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground">{tr("Dex paid")}</span>}
                          </p>
                        </div>
                      </div>
                    </TradeFlash>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold">{px(t.price)}</td>
                  <td className="px-3 py-2.5 text-right text-muted-foreground">{age(t.createdAt)}</td>
                  <td className="px-3 py-2.5 text-right">{f && !Number.isNaN(f.buys) ? int(f.buys) : "-"}</td>
                  <td className="px-3 py-2.5 text-right">{f && !Number.isNaN(f.sells) ? int(f.sells) : "-"}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{usd(f?.vol)}</td>
                  <td className="px-3 py-2.5 text-right">{f?.makers != null ? int(f.makers) : "-"}</td>
                  <td className="px-3 py-2.5 text-right font-semibold"><Pct v={t.change5m} /></td>
                  <td className="px-3 py-2.5 text-right font-semibold"><Pct v={t.change1h} /></td>
                  <td className="px-3 py-2.5 text-right font-semibold"><Pct v={t.change6h} /></td>
                  <td className="px-3 py-2.5 text-right font-semibold"><Pct v={t.change24h} /></td>
                  <td className="px-3 py-2.5 text-right font-semibold">{usd(t.liquidity)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{usd(t.mcap)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
