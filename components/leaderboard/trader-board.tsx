"use client";
/**
 * Leaderboard des traders d'OM (comme les apps de trading) : onglets Abonnements / Classement, squads en « clans »,
 * filtre de réseau, période, rang de la personne connectée, puis le top 100 avec la squad de chacun.
 */
import { thumb } from "@/lib/thumb";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Share } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import type { BoardClan, BoardEntry, BoardPeriod } from "@/lib/trader-board";

type Data = { entries: BoardEntry[]; clans: BoardClan[]; following: string[]; me: { wallet: string; rank: number | null; pnlUsd: number; avatar: string } | null };
const PERIODS: { k: BoardPeriod; label: string }[] = [{ k: "24h", label: "24h" }, { k: "7d", label: "7d" }, { k: "30d", label: "30d" }, { k: "all", label: "All" }];
const CHAINS = [{ k: "all", label: "All" }, { k: "solana", label: "Solana" }, { k: "arc", label: "Arc" }] as const;

const money = (n: number) => `${n >= 0 ? "+" : "-"}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plain = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Couronne de laurier avec le rang au milieu (or, argent, bronze) : petites feuilles posées sur deux arcs */
function Laurel({ n }: { n: number }) {
  const c = n === 1 ? "#f5c542" : n === 2 ? "#c9ced6" : "#d08a4b";
  const leaves: React.ReactNode[] = [];
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    const t = ((26 + i * 27) * Math.PI) / 180; // du bas vers le haut, de chaque côté
    const x = 22 + side * 15 * Math.sin(t), y = 20 + 14 * Math.cos(t);
    const rot = side * ((26 + i * 27) - 180);
    leaves.push(<ellipse key={`${side}${i}`} cx={x.toFixed(1)} cy={y.toFixed(1)} rx="2" ry="4" fill={c} transform={`rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})`} />);
  }
  return (
    <span className="relative flex h-10 w-11 items-center justify-center">
      <svg viewBox="0 0 44 40" className="absolute inset-0 size-full" aria-hidden>{leaves}</svg>
      <span className="num relative text-[17px] font-extrabold" style={{ color: c }}>{n}</span>
    </span>
  );
}

function Faces({ src, size = 22 }: { src: string[]; size?: number }) {
  return (
    <span className="flex">
      {src.map((s, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={s} alt="" className="rounded-full border-2 border-card object-cover" style={{ width: size, height: size, marginLeft: i ? -size / 3 : 0 }} />
      ))}
    </span>
  );
}

export function TraderBoard() {
  const { tr } = useT();
  const [tab, setTab] = useState<"following" | "ranking">("ranking");
  const [period, setPeriod] = useState<BoardPeriod>("24h");
  const [chain, setChain] = useState<(typeof CHAINS)[number]["k"]>("all");
  const [menu, setMenu] = useState(false);
  const [d, setD] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let off = false;
    setLoading(true);
    fetch(`/api/leaderboard/traders?period=${period}&chain=${chain}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((j: Data | null) => { if (!off) { if (j) setD(j); setLoading(false); } })
      .catch(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [period, chain]);
  useEffect(() => {
    if (!menu) return;
    const off = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [menu]);

  const followSet = useMemo(() => new Set(d?.following ?? []), [d]);
  const followed = useMemo(() => (d?.entries ?? []).filter((e) => followSet.has(e.wallet)), [d, followSet]);
  const rows = tab === "following" ? followed : d?.entries ?? [];

  async function shareRank() {
    const url = `${window.location.origin}/leaderboard`;
    const text = d?.me?.rank ? tr("I am #{n} on the OMdotfun leaderboard", { n: d.me.rank }) : tr("OMdotfun trader leaderboard");
    try { if (navigator.share) await navigator.share({ url, text }); else { await navigator.clipboard.writeText(url); toast.success(tr("Link copied")); } } catch { /* annulé */ }
  }

  return (
    <div className="mx-auto max-w-xl pb-10">
      {/* Onglets */}
      <div className="flex border-b border-border">
        {(["following", "ranking"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={`relative flex-1 py-3.5 text-[16px] font-semibold ${tab === k ? "text-foreground" : "text-muted-foreground"}`}>
            {k === "following" ? `${tr("Following")} (${followed.length})` : tr("Ranking")}
            {tab === k && <span className="absolute inset-x-8 -bottom-px h-[3px] rounded-full bg-foreground" />}
          </button>
        ))}
      </div>

      {/* Squads (clans) */}
      {tab === "ranking" && (d?.clans.length ?? 0) > 0 && (
        <section className="pt-4">
          <div className="flex items-center justify-between px-4">
            <p className="flex items-center gap-2 text-[20px] font-bold">{tr("Squads")}<span className="rounded-md bg-muted px-1.5 py-0.5 text-[12px] font-bold text-foreground">{tr("New")}</span></p>
            <Link href="/squads" className="flex items-center gap-0.5 text-[14px] font-medium text-muted-foreground hover:text-foreground">{tr("See all")}<ChevronRight className="size-4" /></Link>
          </div>
          <div className="mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-hscroll>
            {d!.clans.map((c) => (
              <Link key={c.id} href={`/squads/${c.id}`} className="flex w-[164px] shrink-0 snap-start flex-col items-center rounded-[24px] border border-border bg-card px-3 pb-3 pt-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.logo ? <img src={c.logo} alt="" className="size-16 rounded-2xl object-cover" /> : <span className="flex size-16 items-center justify-center rounded-2xl bg-muted text-[22px] font-extrabold">{c.name.slice(0, 1)}</span>}
                <p className="mt-2.5 max-w-full truncate text-[16px] font-bold">{c.name}</p>
                <div className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                  {c.faces.length > 0 && <Faces src={c.faces} size={20} />}
                  <span className="num">{tr("{n} members", { n: c.members })}</span>
                </div>
                <span className="num mt-2.5 w-full rounded-full border border-border py-1.5 text-center text-[14px] font-bold text-up">{plain(c.valueUsd)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Filtres : réseau et période */}
      <div className="flex items-center justify-between gap-2 px-4 pt-5">
        <div ref={menuRef} className="relative">
          <button onClick={() => setMenu((v) => !v)} className="flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-[15px] font-bold">
            {tr(CHAINS.find((c) => c.k === chain)!.label)}<ChevronDown className="size-4 text-muted-foreground" />
          </button>
          {menu && (
            <div className="absolute left-0 top-12 z-20 w-40 overflow-hidden rounded-2xl border border-border bg-card p-1 shadow-xl">
              {CHAINS.map((c) => (
                <button key={c.k} onClick={() => { setChain(c.k); setMenu(false); }} className={`flex w-full items-center rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold ${chain === c.k ? "bg-muted" : "hover:bg-muted/60"}`}>{tr(c.label)}</button>
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button key={p.k} onClick={() => setPeriod(p.k)} className={`h-9 rounded-xl px-3 text-[14px] font-bold ${period === p.k ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{tr(p.label)}</button>
          ))}
        </div>
      </div>

      {/* Mon rang */}
      <div className="mx-4 mt-4 flex items-center gap-3.5 rounded-[22px] bg-card p-4">
        {d?.me
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={thumb(d.me.avatar, 56)} alt="" className="size-14 rounded-full object-cover" />
          : <span className="size-14 rounded-full bg-muted" />}
        <div className="min-w-0 flex-1">
          <p className="text-[14px] text-muted-foreground">{tr("Your rank")}</p>
          <p className="num text-[20px] font-bold"># {d?.me?.rank ?? "-"}</p>
        </div>
        {d?.me
          ? <span className={`num text-[19px] font-bold ${d.me.pnlUsd > 0 ? "text-up" : d.me.pnlUsd < 0 ? "text-down" : "text-muted-foreground"}`}>{d.me.pnlUsd ? money(d.me.pnlUsd) : "$0"}</span>
          : <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="h-9 rounded-full bg-foreground px-4 text-[14px] font-bold text-background">{tr("Connect")}</button>}
        <button onClick={shareRank} aria-label={tr("Share")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><Share className="size-5" /></button>
      </div>

      {/* Classement */}
      {loading && !d ? <div className="flex justify-center py-14"><Mirage className="size-5 text-muted-foreground" /></div> : rows.length === 0 ? (
        <p className="px-6 py-14 text-center text-[14px] text-muted-foreground">{tab === "following" ? tr("None of the people you follow traded in this period.") : tr("No trades on OM in this period yet.")}</p>
      ) : (
        <ol className={`mt-2 ${loading ? "opacity-60" : ""}`}>
          {rows.map((e) => (
            <li key={e.wallet}>
              <Link href={`/profile/${e.wallet}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/30">
                <span className="flex w-11 shrink-0 justify-center">{e.rank <= 3 ? <Laurel n={e.rank} /> : <span className="num text-[16px] font-bold text-muted-foreground">{e.rank}</span>}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb(e.avatar, 48)} alt="" className="size-12 shrink-0 rounded-full object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[16px] font-bold">{e.name}</span>
                    {e.squad?.logo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={e.squad.logo} alt={e.squad.name} title={e.squad.name} className="size-5 shrink-0 rounded-md object-cover" />
                    )}
                  </span>
                  {e.username && <span className="block truncate text-[14px] text-muted-foreground">@{e.username}</span>}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`num text-[17px] font-bold ${e.pnlUsd >= 0 ? "text-up" : "text-down"}`}>{money(e.pnlUsd)}</span>
                  {e.tokens.length > 0 && (
                    <span className="flex items-center">
                      <Faces src={e.tokens} size={22} />
                      {e.tokenCount > e.tokens.length && <span className="num -ml-1.5 flex h-[22px] items-center rounded-full bg-muted px-1.5 text-[11px] font-bold">{e.tokenCount - e.tokens.length}+</span>}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <p className="px-6 pt-4 text-center text-[11.5px] text-muted-foreground">{tr("Realized gains on trades made on OM. Sales of tokens not bought on OM are not counted.")}</p>
    </div>
  );
}
