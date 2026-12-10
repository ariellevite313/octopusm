"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useT } from "@/lib/i18n";
import { EVM_CHAINS, isEvmChain } from "@/lib/swap/evm";
import { EXTRA_EXPLORERS, GT_NET, type TerminalChain } from "@/lib/terminal";
import type { LiveTrade } from "@/app/api/terminal/live-trades/route";
import { onTokenTrade, solUsd } from "@/lib/pumpportal";
import { TOKEN_TRADE } from "./chart-shake";
import { Segmented } from "@/components/motion/moments";
import { loadKols, type KolInfo } from "@/lib/kols-client";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const usd = (n: number) => (n > 0 && n < 0.01 ? "<$0.01" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(n < 10 ? 2 : 0)}`);
const qty = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
function ago(t: number): string {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

/** Fil des trades en direct d'un token (tous les wallets), rafraîchi toutes les 5 secondes quand la page est visible. */
export function LiveTrades({ chain, pool, mint }: { chain: TerminalChain; pool: string; mint: string }) {
  const { tr } = useT();
  const [rows, setRows] = useState<LiveTrade[] | null>(null);
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  // Filtres : tout le monde ou seulement les wallets que je suis ; robots (snipers, rythmes de machine) masqués ou non
  const [who, setWho] = useState<"all" | "kol" | "fomo" | "following">("all");
  // KOLs (nom et photo) : chargés tout de suite sur Solana pour les montrer dans la liste
  const [kols, setKols] = useState<Map<string, KolInfo> | null>(null);
  useEffect(() => {
    if (chain !== "solana" || kols) return;
    loadKols().then(setKols);
  }, [chain, kols]);
  const [noBots, setNoBots] = useState(false);
  const [following, setFollowing] = useState<Set<string> | null>(null);
  const [bots, setBots] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (who !== "following" || following) return;
    fetch("/api/terminal/tracked").then((r) => (r.ok ? r.json() : { wallets: [] })).then((j: { wallets?: { address: string }[] }) => setFollowing(new Set((j.wallets ?? []).map((w) => w.address)))).catch(() => setFollowing(new Set()));
  }, [who, following]);
  useEffect(() => {
    if (!noBots || chain !== "solana") return;
    fetch(`/api/terminal/bots?mint=${mint}`).then((r) => (r.ok ? r.json() : null)).then((j: { wallets?: { owner: string }[] } | null) => setBots(new Set((j?.wallets ?? []).map((w) => w.owner)))).catch(() => {});
  }, [noBots, chain, mint]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string>>(new Set());
  const [, tick] = useState(0);
  const [failed, setFailed] = useState(false);
  const network = GT_NET[chain];

  useEffect(() => {
    if (!network) return;
    let off = false;
    seen.current = new Set();
    setRows(null);
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/terminal/live-trades?network=${network}${pool ? `&pool=${encodeURIComponent(pool)}` : ""}&mint=${encodeURIComponent(mint)}`)
        .then((r) => (r.ok ? r.json() : null)).then((j: { trades?: LiveTrade[] } | null) => {
          // Source occupée : on réessaie au prochain tour sans afficher « aucun trade » à tort
          if (off || !j?.trades) { if (!off) setFailed(true); return; }
          setFailed(false);
          const first = seen.current.size === 0;
          const added = new Set(j.trades.filter((x) => !seen.current.has(x.tx)).map((x) => x.tx));
          j.trades.forEach((x) => seen.current.add(x.tx));
          setRows((prev) => {
            const by = new Map((prev ?? []).map((x) => [x.tx, x]));
            for (const x of j.trades!) by.set(x.tx, x);
            return [...by.values()].sort((a, b) => b.t - a.t).slice(0, 120);
          });
          if (!first && added.size) {
            setFresh(added); setTimeout(() => !off && setFresh(new Set()), 1500);
            // Le graphique vibre à chaque nouvel achat (ChartShake)
            if (j.trades.some((x) => added.has(x.tx) && x.side === "buy")) window.dispatchEvent(new CustomEvent(TOKEN_TRADE, { detail: { mint, side: "buy" } }));
          }
        }).catch(() => { if (!off) setFailed(true); });
    };
    load();
    const every = setInterval(load, 5000);
    const clock = setInterval(() => tick((n) => n + 1), 1000);
    return () => { off = true; clearInterval(every); clearInterval(clock); };
  }, [network, pool, mint]);

  // Solana : trades pump.fun / PumpSwap / LetsBonk à la seconde (PumpPortal), avant même que GeckoTerminal les voie
  useEffect(() => {
    if (chain !== "solana") return;
    let sol: number | null = null;
    solUsd().then((v) => { sol = v; });
    return onTokenTrade(mint, (m) => {
      if (seen.current.has(m.signature) || !(m.tokenAmount > 0)) return;
      seen.current.add(m.signature);
      const usdV = sol ? m.solAmount * sol : 0;
      const row: LiveTrade = { tx: m.signature, wallet: m.traderPublicKey, side: m.txType, usd: usdV, amount: m.tokenAmount, price: usdV / m.tokenAmount, t: Date.now() };
      setRows((r) => [row, ...(r ?? [])].slice(0, 120));
      setFresh(new Set([m.signature]));
      setTimeout(() => setFresh(new Set()), 1500);
    });
  }, [chain, mint]);

  if (!network) return <p className="py-8 text-center text-sm text-muted-foreground">{tr("Live trades not available on this network yet.")}</p>;
  if (!rows && failed) return <p className="py-8 text-center text-sm text-muted-foreground">{tr("Trades are slow to load, retrying...")}</p>;
  if (!rows) return <div className="space-y-2 py-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-muted" />)}</div>;

  const base = chain === "solana" ? "https://solscan.io" : isEvmChain(chain) ? EVM_CHAINS[chain].explorer : EXTRA_EXPLORERS[chain] ?? null;
  const list = rows.filter((r) => (side === "all" || r.side === side)
    && (who === "all" || (who === "kol" ? !!kols?.has(r.wallet) : who === "fomo" ? r.via === "fomo" : !!following?.has(r.wallet)))
    && (!noBots || !bots.has(r.wallet)));
  const buys = rows.filter((r) => r.side === "buy").reduce((s, r) => s + r.usd, 0);
  const sells = rows.filter((r) => r.side === "sell").reduce((s, r) => s + r.usd, 0);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 pb-2">
        <Segmented size="sm" value={side} onChange={setSide} options={[{ value: "all", label: tr("All") }, { value: "buy", label: tr("Buys") }, { value: "sell", label: tr("Sells") }]} />
        <p className="num text-[12px] text-muted-foreground"><span className="text-up">{usd(buys)}</span> / <span className="text-down">{usd(sells)}</span></p>
      </div>
      <div className="scrollbar-none flex items-center gap-2 overflow-x-auto pb-2">
        {(chain === "solana" ? (["all", "kol", "fomo", "following"] as const) : (["all", "following"] as const)).map((k) => (
          <button key={k} onClick={() => setWho(k)} className={`h-8 shrink-0 rounded-full px-3 text-[12px] font-bold ${who === k ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>
            {k === "all" ? tr("Everyone") : k === "kol" ? "KOL" : k === "fomo" ? "Fomo" : tr("Following")}
          </button>
        ))}
        {chain === "solana" && (
          <label className="ml-auto flex shrink-0 items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            <input type="checkbox" checked={noBots} onChange={(e) => setNoBots(e.target.checked)} className="size-4 accent-foreground" />{tr("Filter bots")}
          </label>
        )}
      </div>
      {who === "following" && following && following.size === 0 && <p className="pb-2 text-[12px] text-muted-foreground">{tr("You follow no wallet yet. Add some in Tracked wallets.")}</p>}
      <div className="grid grid-cols-[2.5rem_1fr_1fr_1fr_1.25rem] gap-2 border-b border-border pb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <span>{tr("Age")}</span><span>{tr("Value")}</span><span className="text-right">{tr("Amount")}</span><span className="text-right">{tr("Trader")}</span><span />
      </div>
      {list.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{tr("No trades yet.")}</p>}
      {list.map((r) => (
        <div key={r.tx} className={`grid grid-cols-[2.5rem_1fr_1fr_1fr_1.25rem] items-center gap-2 border-b border-border/50 py-2 text-[13px] transition-colors duration-700 ${fresh.has(r.tx) ? (r.side === "buy" ? "bg-up/10" : "bg-down/10") : ""}`}>
          <span className="num text-muted-foreground">{ago(r.t)}</span>
          <span className={`num font-semibold ${r.side === "buy" ? "text-up" : "text-down"}`}>{r.side === "buy" ? "+" : "-"}{usd(r.usd)}</span>
          <span className="num text-right text-foreground">{qty(r.amount)}</span>
          {base ? <a href={`${base}/${chain === "solana" ? "account" : "address"}/${r.wallet}`} target="_blank" rel="noopener noreferrer" className="num flex min-w-0 items-center justify-end gap-1.5 text-right text-foreground/80 hover:text-foreground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {kols?.get(r.wallet)?.image && <img src={kols.get(r.wallet)!.image!} alt="" loading="lazy" className="size-4 shrink-0 rounded-full object-cover" />}
              <span className="truncate">{kols?.get(r.wallet)?.name || short(r.wallet)}</span>
              {r.via === "fomo" && <span className="shrink-0 rounded bg-muted px-1 text-[9px] font-bold text-muted-foreground">FOMO</span>}
            </a>
            : <span className="num truncate text-right text-foreground/80">{short(r.wallet)}</span>}
          {base ? <a href={`${base}/tx/${r.tx}`} target="_blank" rel="noopener noreferrer" aria-label={tr("Explorer")} className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-3.5" /></a> : <span />}
        </div>
      ))}
    </div>
  );
}
