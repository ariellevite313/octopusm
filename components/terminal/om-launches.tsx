"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Onglet « OM Launches » du Terminal : les tokens lancés sur le launchpad d'OM (Solana et Arc).
 * Nouveaux, plus grosse capitalisation ou diplômés ; un geste ouvre le token dans le Terminal,
 * et le bouton « Lancer » mène au formulaire du launchpad.
 */
import { thumb } from "@/lib/thumb";
import { CoinsIcon } from "@/components/shared/coins-icon";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { Segmented } from "@/components/motion/moments";
import { SolanaMark, ArcMark } from "@/components/shared/solana-mark";
import { VerifiedTokenBadge } from "@/components/shared/verified-token-badge";
import type { LaunchpadToken } from "@/services/launchpad-service";

type Sort = "new" | "top" | "graduated";
const usd = (n: number | null) => (n == null ? "-" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const age = (iso: string) => { const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000); return m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };

export function OmLaunches({ onOpen }: { onOpen: (mint: string, chain: "solana" | "arc") => void }) {
  const { tr } = useT();
  const [sort, setSort] = useState<Sort>("new");
  const [rows, setRows] = useState<(LaunchpadToken & { chain?: string })[] | null>(null);

  useEffect(() => {
    let off = false;
    setRows(null);
    const q = sort === "graduated" ? "tab=graduated&sort=market_cap_desc" : sort === "top" ? "sort=market_cap_desc" : "sort=new";
    const load = () => fetch(`/api/launchpad/tokens?${q}&limit=50`).then((r) => (r.ok ? r.json() : { tokens: [] })).then((j) => { if (!off) setRows(j.tokens ?? []); }).catch(() => { if (!off) setRows([]); });
    load();
    const every = setInterval(() => { if (document.visibilityState === "visible") load(); }, 30_000);
    return () => { off = true; clearInterval(every); };
  }, [sort]);

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center gap-2">
        <Segmented size="sm" className="flex-1" value={sort} onChange={setSort} options={[{ value: "new", label: tr("New") }, { value: "top", label: tr("Top market cap") }, { value: "graduated", label: tr("Graduated") }]} />
        <Link href="/launchpad/create" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 text-[13px] font-bold text-background"><CoinsIcon className="size-[18px]" />{tr("Launch")}</Link>
      </div>
      {rows === null ? (
        <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{tr("No token launched on OM yet.")}</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-[22px] border border-border bg-card">
          {rows.filter((t) => t.mint_address).map((t) => {
            const chain = t.chain === "arc" ? "arc" : "solana";
            return (
              <li key={t.id}>
                <button onClick={() => onOpen(t.mint_address!, chain)} className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-muted/40">
                  <span className="relative shrink-0">
                    {t.logo_url ? <img src={thumb(t.logo_url, 48)} alt="" className="size-12 rounded-2xl object-cover" /> : <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-[16px] font-bold">{t.ticker.slice(0, 2)}</span>}
                    <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-background ring-2 ring-background">{chain === "arc" ? <ArcMark className="size-3.5" /> : <SolanaMark className="size-3.5" />}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[15px] font-bold">{t.name}</span>
                      {t.is_verified && <VerifiedTokenBadge className="size-4 shrink-0" />}
                    </span>
                    <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                      <span className="font-semibold">${t.ticker}</span>
                      <span>·</span><span className="num">{age(t.created_at)}</span>
                      {t.creator_avatar_src && <img src={thumb(t.creator_avatar_src, 16)} alt="" className="size-4 rounded-full object-cover" />}
                      {t.creator_display_name && <span className="truncate">{t.creator_display_name}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="num block text-[15px] font-bold">{usd(t.market_cap_usd)}</span>
                    <span className="num block text-[12px] text-muted-foreground">{t.status === "graduated" ? tr("Graduated") : `${tr("Vol")} ${usd(t.volume_24h_usd)}`}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
