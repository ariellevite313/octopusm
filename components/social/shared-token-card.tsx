"use client";

/**
 * Carte d'un token partagé par lien dans une publication (omdot.fun/share/token/<adresse> ou /terminal?mint=<adresse>).
 * Le token est pris à son adresse exacte (et non à son ticker, que plusieurs tokens peuvent porter) : prix, variation,
 * capitalisation et graphique réels, avec le logo choisi par OM. Un clic ouvre le token dans le Terminal.
 */
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { GT_NET, logoFor, type TerminalChain } from "@/lib/terminal";
import { MiniTokenCard } from "./mini-token-card";
export { sharedTokenOf } from "@/lib/social/shared-token";

type Stats = { symbol?: string | null; name?: string | null; logo?: string | null; price: number | null; mcap: number | null; change24h: number | null; pool: string | null };


export function SharedTokenCard({ mint, chain }: { mint: string; chain: TerminalChain }) {
  const { tr } = useT();
  const [s, setS] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/terminal/stats?chain=${chain}&mint=${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!live) return; if (j?.stats) setS(j.stats); else setFailed(true); }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [mint, chain]);
  // Courbe des dernières 24 h (bougies d'une heure)
  const [pts, setPts] = useState<number[]>([]);
  useEffect(() => {
    if (!s?.pool) return;
    let live = true;
    fetch(`https://api.geckoterminal.com/api/v2/networks/${GT_NET[chain] ?? chain}/pools/${s.pool}/ohlcv/hour?aggregate=1&limit=24&currency=usd`).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!live) return; const l = ((j?.data?.attributes?.ohlcv_list ?? []) as number[][]).map((c) => [c[0], c[4]]).sort((a, b) => a[0] - b[0]).map((c) => c[1]); setPts(l); }).catch(() => {});
    return () => { live = false; };
  }, [s?.pool, chain]);
  if (failed) return null;
  if (!s) return <div className="mt-3 h-[70px] animate-pulse rounded-2xl bg-muted/30" />;
  const logo = logoFor(mint, s.logo ?? null);
  const href = `/terminal?${chain !== "solana" ? `chain=${chain}&` : ""}mint=${mint}`;
  return <MiniTokenCard href={href} logo={logo} name={s.name || s.symbol || tr("Token")} symbol={s.symbol ? `$${s.symbol}` : ""} price={s.price} change={s.change24h} points={pts} />;
}
