"use client";

/** Profil : ce que la personne a dans son portefeuille, en dollars, la variation et le graphique (1D, 1W, 1M, All). */
import { useEffect, useState } from "react";
import { AreaChart, Area, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { fmt } from "@/lib/format";
import { useT } from "@/lib/i18n";

type Range = "1D" | "1W" | "1M" | "ALL";
const RANGES: Range[] = ["1D", "1W", "1M", "ALL"];
type Data = { total: number; change24h: number; series: { t: string; usd: number }[] };

export function ProfileWorth({ wallet }: { wallet: string }) {
  const { tr, lang } = useT();
  const [range, setRange] = useState<Range>("1D");
  // Point sous le doigt : le solde et la date de ce moment s'affichent en haut
  const [hover, setHover] = useState<number | null>(null);
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    fetch(`/api/profile/worth?wallet=${encodeURIComponent(wallet)}&range=${range}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!off) setD({ total: Number(j.total) || 0, change24h: Number(j.change24h) || 0, series: Array.isArray(j.series) ? j.series : [] }); })
      .catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [wallet, range]);

  // Variation : sur la période du graphique s'il a au moins 2 points, sinon celle du jour
  const pts = d?.series ?? [];
  const delta = d ? (range !== "1D" && pts.length >= 2 ? d.total - pts[0].usd : d.change24h) : 0;
  const base = d ? d.total - delta : 0;
  const pct = base > 0 ? (delta / base) * 100 : 0;
  const up = delta >= 0;
  const color = up ? "#22c55e" : "#ef4444";
  const chart = pts.length >= 2 ? [...pts.map((p) => ({ v: p.usd, t: p.t })), { v: d?.total ?? 0, t: new Date().toISOString() }] : [];
  const hv = hover != null ? chart[hover] : null;
  const shown = hv ? hv.v : d?.total ?? 0;
  const hDelta = hv && chart.length ? hv.v - chart[0].v : null;
  const hPct = hDelta != null && chart[0]?.v > 0 ? (hDelta / chart[0].v) * 100 : null;

  return (
    <div className="pt-1">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {d ? (
            <>
              <p className="num text-[40px] font-bold leading-[1.05] tracking-[-0.035em]">${fmt(shown)}</p>
              {hv && hDelta != null ? (
                <p className="num mt-1.5 flex flex-wrap items-center gap-2 text-[14px] font-semibold" style={{ color: hDelta >= 0 ? "#22c55e" : "#ef4444" }}>
                  <span>{hDelta >= 0 ? "+" : "-"}${fmt(Math.abs(hDelta))}</span>
                  {hPct != null && <span className="rounded-md px-1.5 py-0.5" style={{ background: `${hDelta >= 0 ? "#22c55e" : "#ef4444"}1f` }}>{hDelta >= 0 ? "↑" : "↓"} {Math.abs(hPct).toFixed(1)}%</span>}
                  <span className="font-medium text-muted-foreground">{new Date(hv.t).toLocaleString(lang || undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </p>
              ) : Math.abs(delta) >= 0.01 && (
                <p className="num mt-1.5 flex items-center gap-2 text-[14px] font-semibold" style={{ color }}>
                  <span>{up ? "+" : "-"}${fmt(Math.abs(delta))}</span>
                  <span className="rounded-md px-1.5 py-0.5" style={{ background: `${color}1f` }}>{up ? "↑" : "↓"} {Math.abs(pct).toFixed(1)}%</span>
                </p>
              )}
            </>
          ) : failed ? (
            <p className="num text-[40px] font-bold leading-[1.05] text-muted-foreground">-</p>
          ) : (
            <div className="mt-1 h-10 w-44 animate-pulse rounded-xl bg-muted" />
          )}
        </div>
        <div className="flex shrink-0 gap-0.5 rounded-full border border-border p-1">
          {RANGES.map((r) => (
            <button key={r} onClick={() => setRange(r)} className={`rounded-full px-3 py-1 text-[13px] font-bold transition-colors ${range === r ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
              {r === "ALL" ? tr("All") : r}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-dots -mx-1 mt-3 touch-pan-y select-none rounded-2xl text-foreground" onTouchEnd={() => setHover(null)}>
        {chart.length ? (
          <ResponsiveContainer width="100%" height={170}>
            <AreaChart
              data={chart} margin={{ top: 10, right: 6, left: 6, bottom: 4 }}
              onMouseMove={(s) => setHover(typeof s?.activeTooltipIndex === "number" ? s.activeTooltipIndex : null)}
              onMouseLeave={() => setHover(null)}
            >
              <defs>
                <linearGradient id="grad-worth" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.16} />
                  <stop offset="95%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={["auto", "auto"]} />
              {/* Trait vertical sous le doigt ; la valeur s'affiche en haut, pas dans une bulle */}
              <Tooltip content={() => null} cursor={{ stroke: "currentColor", strokeOpacity: 0.35, strokeWidth: 1 }} isAnimationActive={false} />
              <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2.5} fill="url(#grad-worth)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-[120px] items-center justify-center text-[13px] text-muted-foreground">{tr("The chart fills in over time")}</div>
        )}
      </div>
    </div>
  );
}
