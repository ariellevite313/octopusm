"use client";
/**
 * Onglets du token dans le Terminal : Traders (qui a le plus gagné sur les derniers trades) et Mes ordres (ordres limités ouverts).
 */
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { GT_NET, type TerminalChain } from "@/lib/terminal";
import type { LiveTrade } from "@/app/api/terminal/live-trades/route";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const usd = (n: number) => { const a = Math.abs(n); const s = a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a.toFixed(a < 10 ? 2 : 0); return `${n < 0 ? "-" : ""}$${s}`; };

/** Traders : achats, ventes et gain réalisé de chaque wallet sur les derniers trades du token. */
export function TradersTab({ chain, pool, mint }: { chain: TerminalChain; pool: string | null; mint: string }) {
  const { tr } = useT();
  const [rows, setRows] = useState<{ wallet: string; bought: number; sold: number; pnl: number; n: number }[] | null>(null);
  const network = GT_NET[chain];
  useEffect(() => {
    if (!network) { setRows([]); return; }
    let off = false;
    setRows(null);
    fetch(`/api/terminal/live-trades?network=${network}${pool ? `&pool=${encodeURIComponent(pool)}` : ""}&mint=${encodeURIComponent(mint)}`)
      .then((r) => (r.ok ? r.json() : null)).then((j: { trades?: LiveTrade[] } | null) => {
        const by = new Map<string, { wallet: string; bought: number; sold: number; pnl: number; n: number }>();
        for (const x of j?.trades ?? []) {
          const e = by.get(x.wallet) ?? { wallet: x.wallet, bought: 0, sold: 0, pnl: 0, n: 0 };
          if (x.side === "buy") e.bought += x.usd; else e.sold += x.usd;
          e.n++; e.pnl = e.sold - e.bought;
          by.set(x.wallet, e);
        }
        if (!off) setRows([...by.values()].sort((a, b) => b.pnl - a.pnl).slice(0, 50));
      }).catch(() => { if (!off) setRows([]); });
    return () => { off = true; };
  }, [network, pool, mint]);
  if (!rows) return <div className="space-y-2 py-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-muted" />)}</div>;
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted-foreground">{tr("No trades yet.")}</p>;
  const base = chain === "solana" ? "https://solscan.io/account/" : null;
  return (
    <div>
      <p className="pb-2 text-[12px] text-muted-foreground">{tr("Based on the latest trades of this token")}</p>
      <div className="grid grid-cols-[1.5rem_1fr_1fr_1fr_1fr] gap-2 border-b border-border pb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <span>#</span><span>{tr("Trader")}</span><span className="text-right">{tr("Bought")}</span><span className="text-right">{tr("Sold")}</span><span className="text-right">PnL</span>
      </div>
      {rows.map((r, i) => (
        <div key={r.wallet} className="grid grid-cols-[1.5rem_1fr_1fr_1fr_1fr] items-center gap-2 border-b border-border/50 py-2 text-[13px]">
          <span className="num text-muted-foreground">{i + 1}</span>
          {base ? <a href={base + r.wallet} target="_blank" rel="noopener noreferrer" className="num truncate font-semibold">{short(r.wallet)}</a> : <span className="num truncate font-semibold">{short(r.wallet)}</span>}
          <span className="num text-right text-up">{usd(r.bought)}</span>
          <span className="num text-right text-down">{usd(r.sold)}</span>
          <span className={`num text-right font-bold ${r.pnl >= 0 ? "text-up" : "text-down"}`}>{usd(r.pnl)}</span>
        </div>
      ))}
    </div>
  );
}

type Order = { orderKey: string; inputMint: string; outputMint: string; makingAmount: string; takingAmount: string; createdAt: string };
const SOL = "So11111111111111111111111111111111111111112";

/** Mes ordres limités ouverts sur ce token (Solana). La gestion se fait dans la fiche des ordres limités. */
export function OrdersTab({ mint, signedIn, onManage }: { mint: string; signedIn: boolean; onManage: () => void }) {
  const { tr } = useT();
  const [orders, setOrders] = useState<Order[] | null>(null);
  useEffect(() => {
    if (!signedIn) { setOrders([]); return; }
    let off = false;
    fetch(`/api/terminal/limit?mint=${mint}`).then((r) => r.json()).then((j) => { if (!off) setOrders(j.orders ?? []); }).catch(() => { if (!off) setOrders([]); });
    return () => { off = true; };
  }, [mint, signedIn]);
  if (!signedIn) return (
    <div className="py-8 text-center">
      <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="h-11 rounded-full bg-foreground px-6 text-[14px] font-bold text-background">{tr("Connect Wallet")}</button>
    </div>
  );
  if (!orders) return <div className="space-y-2 py-2">{Array.from({ length: 3 }, (_, i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-muted" />)}</div>;
  return (
    <div>
      {orders.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{tr("No open order on this token.")}</p> : orders.map((o) => {
        const buy = o.inputMint === SOL;
        return (
          <div key={o.orderKey} className="flex items-center justify-between border-b border-border py-2.5 text-[14px]">
            <span className={`font-semibold ${buy ? "text-up" : "text-down"}`}>{tr(buy ? "Limit buy" : "Limit sell")}</span>
            <span className="num text-muted-foreground">{new Date(o.createdAt).toLocaleDateString()}</span>
          </div>
        );
      })}
      <button onClick={onManage} className="mt-4 h-11 w-full rounded-full border border-border text-[14px] font-bold">{tr("Limit and TWAP")}</button>
    </div>
  );
}
