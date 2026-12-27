"use client";

import { thumb } from "@/lib/thumb";
import { useState, useEffect, useCallback, type CSSProperties } from "react";
import Link from "next/link";
import { Trophy, ArrowLeft, Crown, ChevronDown, X } from "lucide-react";
import { DesktopBoard, CONFETTI, type BoardRow } from "@/components/leaderboard/desktop-board";
import { PlatformStatsInline } from "@/components/launchpad/platform-stats";
import type { LeaderboardEntry } from "@/app/api/leaderboard/route";
import { useT } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import { T, LOCALES } from "@/lib/i18n-mark";

type Period = "24h" | "7d" | "30d" | "1y" | "all";

const PERIODS: { key: Period; label: string }[] = [
  { key: "24h", label: "24H"  },
  { key: "7d",  label: "7D"   },
  { key: "30d", label: "30D"  },
  { key: "1y",  label: "1Y"   },
  { key: "all", label: T("All")  },
];

function short(addr: string) {
  return `${addr.slice(0, 5)}…${addr.slice(-4)}`;
}

function Avatar({ entry, size = "md" }: { entry: LeaderboardEntry; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "size-7" : "size-11";
  const txt = size === "sm" ? "text-[10px]" : "text-xs";
  const initials = (entry.displayName ?? entry.walletAddress).slice(0, 2).toUpperCase();
  if (entry.avatarSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumb(entry.avatarSrc, 64)}
        alt={entry.displayName ?? entry.walletAddress}
        className={`${dim} shrink-0 rounded-[28%] object-cover`}
      />
    );
  }
  return (
    <div className={`${dim} rounded-[28%] bg-primary/20 flex items-center justify-center ${txt} font-bold text-primary flex-shrink-0`}>
      {initials}
    </div>
  );
}

function displayLabel(entry: LeaderboardEntry) {
  return entry.displayName ?? short(entry.walletAddress);
}

/** Gains dans la devise du créateur : SOL (Solana) ou USDC (Arc / MetaMask). */
function fmtFee(e: { totalFee?: number; totalFeeSol: number; currency?: "SOL" | "USDC"; usdValue?: number | null }, lang: Lang) {
  // Tout le monde en dollars (SOL converti au prix du marché, USDC = 1 $)
  if (e.usdValue != null) {
    const v = e.usdValue;
    return v >= 1000 ? `$${v.toLocaleString(LOCALES[lang], { maximumFractionDigits: 0 })}` : `$${v.toFixed(2)}`;
  }
  const cur = e.currency ?? "SOL";
  const n = e.totalFee ?? e.totalFeeSol;
  if (n === 0) return `0 ${cur}`;
  if (cur === "USDC") return `${n >= 1000 ? n.toLocaleString(LOCALES[lang], { maximumFractionDigits: 0 }) : n.toFixed(2)} USDC`;
  if (n >= 1) return `${n.toFixed(4)} SOL`;
  return `${n.toFixed(6)} SOL`;
}

// ── Visual helpers (podium) ─────────────────────────────────────────────────

const TONES = {
  gold:   { frame: "from-amber-100 via-amber-400 to-amber-700",   num: "from-amber-200 to-amber-500",   glow: "shadow-[0_0_40px_-6px_rgba(245,179,1,0.65)]",  text: "text-amber-400" },
  silver: { frame: "from-zinc-50 via-zinc-300 to-zinc-500",       num: "from-zinc-100 to-zinc-400",     glow: "shadow-[0_0_28px_-8px_rgba(212,212,216,0.5)]", text: "text-zinc-300" },
  bronze: { frame: "from-orange-200 via-orange-500 to-orange-700", num: "from-orange-200 to-orange-500", glow: "shadow-[0_0_28px_-8px_rgba(249,115,22,0.6)]",  text: "text-orange-400" },
  violet: { frame: "from-violet-200 via-violet-500 to-violet-800", num: "from-violet-200 to-violet-500", glow: "shadow-[0_0_28px_-8px_rgba(139,92,246,0.6)]",  text: "text-violet-400" },
} as const;

type Tone = keyof typeof TONES;

const RANK_TONE: Tone[] = ["gold", "silver", "bronze", "violet"];

function FrameCard({ entry, tone, className = "", delay = "0s", winner = false }: { entry: LeaderboardEntry; tone: Tone; className?: string; delay?: string; winner?: boolean }) {
  const t = TONES[tone];
  const initials = (entry.displayName ?? entry.walletAddress).slice(0, 2).toUpperCase();
  return (
    <Link
      href={`/profile/${entry.walletAddress}`}
      style={{ "--delay": delay } as CSSProperties}
      className={`board-reveal relative block aspect-square rounded-[22px] bg-gradient-to-br p-[5px] transition-transform hover:scale-[1.03] ${t.frame} ${t.glow} ${className}`}
    >
      {winner && <span aria-hidden="true" className="winner-ring" style={{ borderRadius: 26 }} />}
      {winner && CONFETTI.map(([dx, dy, rot, c], i) => (
        <span key={i} aria-hidden="true" className="confetti" style={{ "--dx": `${parseInt(dx) * 0.6}px`, "--dy": `${parseInt(dy) * 0.6}px`, "--rot": rot, "--c": c, "--delay": `${1 + (i % 4) * 0.35}s` } as CSSProperties} />
      ))}
      <div className="relative h-full w-full overflow-hidden rounded-[17px] bg-zinc-900">
        {entry.avatarSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb(entry.avatarSrc, 64)} alt={displayLabel(entry)} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-3xl font-black text-white/80">
            {initials}
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-white/10" />
      </div>
      <span className={`absolute -left-1 -top-3 bg-gradient-to-b bg-clip-text text-4xl font-black italic leading-none text-transparent drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)] ${t.num}`}>
        {entry.rank}
      </span>
    </Link>
  );
}

type ChillEntry = { rank: number; wallet: string; usd: number; trades: number; name: string | null; avatar: string | null };

/** Classement « Chill ton sac » : détenteurs qui ont gagné le plus de frais grâce à leurs posts. */
function ChillBoard({ period }: { period: Period }) {
  const { tr } = useT();
  const [rows, setRows] = useState<ChillEntry[] | null>(null);
  useEffect(() => {
    setRows(null);
    fetch(`/api/chill/leaderboard?period=${period}`).then((r) => r.json()).then((j) => setRows(j.entries ?? [])).catch(() => setRows([]));
  }, [period]);
  if (!rows) return <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/60" />)}</div>;
  if (!rows.length) return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="max-w-xs text-sm text-muted-foreground">{tr("No bag earnings yet. Show a token you hold with Chill your bag.")}</p>
      <button onClick={() => window.dispatchEvent(new Event("open-chill"))} className="h-11 rounded-full bg-foreground px-6 text-[15px] font-bold text-background">{tr("Chill your bag")}</button>
    </div>
  );
  const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
  const money = (n: number) => `$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`;
  return (
    <>
    <DesktopBoard
      rows={rows.map((r): BoardRow => ({
        key: r.wallet, href: `/profile/${r.wallet}`, rank: r.rank, name: r.name ?? short(r.wallet), sub: short(r.wallet), avatar: r.avatar,
        score: `+${money(r.usd)}`, chip: r.trades === 1 ? tr("{count} trade", { count: r.trades }) : tr("{count} trades", { count: r.trades }),
      }))}
      logo="/usdc-coin.png" countLabel={tr("Trades")} scoreLabel={tr("Fees earned")} animKey={`chill-${period}`}
    />
    <div className="divide-y divide-border lg:hidden">
      {rows.map((r) => (
        <Link key={r.wallet} href={`/profile/${r.wallet}`} className="flex items-center gap-3 py-3">
          <span className="num w-7 shrink-0 text-center text-sm font-bold text-muted-foreground">{r.rank}</span>
          {r.avatar
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={thumb(r.avatar, 40)} alt="" className="size-10 rounded-full object-cover" />
            : <span className="size-10 rounded-full bg-muted" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold text-foreground">{r.name ?? `${r.wallet.slice(0, 4)}…${r.wallet.slice(-4)}`}</p>
            <p className="text-[12px] text-muted-foreground">{tr("{count} trades", { count: r.trades })}</p>
          </div>
          <span className="num shrink-0 text-[16px] font-bold text-foreground">${r.usd < 1 ? r.usd.toFixed(3) : r.usd.toFixed(2)}</span>
        </Link>
      ))}
    </div>
    </>
  );
}

export function CreatorLeaderboard() {
  const { tr, lang } = useT();
  const [board, setBoard] = useState<"creators" | "chill">("creators");
  const [period,  setPeriod]  = useState<Period>("all");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  const fetchData = useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(`/api/leaderboard?period=${period}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Server error ${res.status}`);
        return res.json() as Promise<{ entries: LeaderboardEntry[] }>;
      })
      .then((json) => { if (!controller.signal.aborted) setEntries(json.entries ?? []); })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError("Failed to load leaderboard. Please try again.");
        setEntries([]);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });

    return controller;
  }, [period]);

  useEffect(() => {
    const controller = fetchData();
    return () => controller.abort();
  }, [fetchData]);

  const top3 = entries.slice(0, 3);
  const rest  = entries.slice(3);
  const picker = <MobilePicker board={board} setBoard={setBoard} period={period} setPeriod={setPeriod} />;

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 lg:max-w-[1180px] lg:py-10">

      {/* Back */}
      <Link
        href="/launchpad"
        className="mb-6 hidden items-center gap-1.5 text-sm lg:inline-flex text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="size-4" />
        {tr("Launchpad")}
      </Link>

      {/* Ordinateur : titre, Créateurs / Chill ton sac et périodes sur la même ligne */}
      {/* Téléphone : ces réglages passent dans le bouton « v » au-dessus de la liste */}
      <div className="hidden lg:mb-6 lg:flex lg:flex-wrap lg:items-center lg:gap-x-8 lg:gap-y-3">
      {/* Title */}
      <div className="mb-6 flex items-center justify-between gap-3 lg:mb-0">
        <div className="flex min-w-0 items-center gap-3">
          <Trophy className="size-6 shrink-0 text-primary" />
          <h1 className="whitespace-nowrap text-[clamp(18px,5.4vw,26px)] font-bold leading-tight tracking-tight text-foreground">{tr("Creator Leaderboard")}</h1>
        </div>
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-muted-foreground">
          {tr("Top 100")}
        </span>
      </div>

      {/* Créateurs | Chill ton sac */}
      <div className="mb-4 flex gap-2 lg:mb-0">
        {([["creators", tr("Creators")], ["chill", tr("Chill your bag")]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setBoard(k)} className={`rounded-2xl px-4 py-2 text-[14px] font-bold ${board === k ? "bg-foreground text-background" : "bg-muted text-foreground"}`}>{label}</button>
        ))}
      </div>

      {/* Period tabs */}
      <div className="mb-6 flex w-fit items-center gap-0.5 rounded-full border border-border p-1 lg:mb-0">
        <Trophy className="mx-2 size-4 text-muted-foreground" />
        {PERIODS.map((p) => (
          <button
            key={p.key}
            onClick={() => setPeriod(p.key)}
            className={`rounded-full px-3 py-1 text-[13px] font-bold transition-all ${
              period === p.key
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tr(p.label)}
          </button>
        ))}
      </div>
      </div>

      {board === "chill" ? <><div className="lg:hidden">{picker}</div><ChillBoard period={period} /></> : loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/60" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-down/12 py-12 text-center text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/10 dark:text-red-400">
          {tr(error)}
        </div>
      ) : entries.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">
          {tr("No claims for this period.")}
        </p>
      ) : (
        <>
        <DesktopBoard
          compact
          rows={entries.map((e): BoardRow => ({
            key: e.walletAddress,
            href: `/profile/${e.walletAddress}`,
            rank: e.rank,
            name: displayLabel(e),
            sub: short(e.walletAddress),
            avatar: e.avatarSrc,
            score: `+${fmtFee(e, lang)}`,
            chip: e.tokenCount !== 1 ? tr("{count} tokens", { count: e.tokenCount }) : tr("{count} token", { count: e.tokenCount }),
          }))}
          logo="/usdc-coin.png"
          countLabel={tr("Tokens")}
          scoreLabel={tr("Fees earned")}
          animKey={`creators-${period}`}
          rankCell={(r) => <span className="num w-6 text-sm font-bold text-muted-foreground">{r.rank}</span>}
          podiumSlot={top3.length >= 3 ? (
            <div className="relative mx-auto grid max-w-[900px] grid-cols-3 items-end gap-10 px-6 pb-4 pt-12">
              {[top3[1], top3[0], top3[2]].map((e, i) => {
                const first = e.rank === 1;
                return (
                  <div key={e.walletAddress} className="relative min-w-0">
                    {first && <Crown className="absolute -top-8 left-1/2 z-10 size-11 -translate-x-1/2 rotate-[8deg] fill-amber-400 text-amber-500 drop-shadow-[0_2px_6px_rgba(245,179,1,0.6)]" />}
                    <div className={`mx-auto ${first ? "w-[250px]" : "w-[200px]"}`}>
                      <FrameCard entry={e} tone={RANK_TONE[e.rank - 1]} delay={first ? "0.45s" : i === 0 ? "0.15s" : "0.3s"} winner={first}
                        className={first ? "rotate-[4deg]" : i === 0 ? "-rotate-[5deg]" : "rotate-[2deg]"} />
                    </div>
                    <p className="mt-5 truncate text-center text-lg font-semibold text-foreground">{displayLabel(e)}</p>
                    <p className="num truncate text-center text-base font-bold text-up">+{fmtFee(e, lang)}</p>
                  </div>
                );
              })}
            </div>
          ) : undefined}
        />
        <div key={period} className="lg:hidden">
          {/* Podium */}
          {top3.length >= 3 && (
            <div className="relative mx-auto mb-8 max-w-[26rem] pb-2 pt-6 lg:sticky lg:top-6 lg:mb-0 lg:max-w-none">
              <div className="grid grid-cols-[1fr_1.15fr] items-start gap-4">
                {/* Leader */}
                <div className="pt-1">
                  <div className="flex items-start gap-2">
                    <span className="bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-[64px] font-black italic leading-[0.85] text-transparent">1</span>
                    <div className="min-w-0 pt-1">
                      <p className="truncate text-lg font-bold tracking-tight text-foreground">{displayLabel(top3[0])}</p>
                      <p className="num text-base font-bold text-up">+{fmtFee(top3[0], lang)}</p>
                    </div>
                  </div>
                </div>
                <div className="relative">
                  <Crown className="absolute -top-5 left-1/2 z-10 size-9 -translate-x-1/2 rotate-[8deg] fill-amber-400 text-amber-500 drop-shadow-[0_2px_6px_rgba(245,179,1,0.6)]" />
                  <FrameCard entry={top3[0]} tone="gold" className="rotate-[4deg]" delay="0.45s" winner />
                </div>
              </div>

              {/* Projecteurs : fond sombre seulement */}
              <div aria-hidden="true" className="pointer-events-none absolute -top-4 inset-x-0 hidden h-[460px] overflow-hidden opacity-60 mix-blend-screen dark:block lg:hidden" style={{ maskImage: "linear-gradient(to bottom, black 55%, transparent)" }}>
                <span className="beam" style={{ "--x": "20%", "--a0": "-22deg", "--a1": "14deg", "--d": "9s" } as CSSProperties} />
                <span className="beam" style={{ "--x": "60%", "--a0": "12deg", "--a1": "-14deg", "--d": "11s" } as CSSProperties} />
                <span className="beam" style={{ "--x": "90%", "--a0": "-14deg", "--a1": "20deg", "--d": "10s" } as CSSProperties} />
              </div>

              {/* #2, #3, #4 */}
              <div className="mt-5 grid grid-cols-3 gap-3">
                {[top3[1], top3[2], entries[3]].filter(Boolean).map((e, i) => (
                  <div key={e.walletAddress} className="min-w-0">
                    <FrameCard entry={e} tone={RANK_TONE[i + 1]} delay={`${0.15 + i * 0.15}s`} className={i === 0 ? "-rotate-[5deg]" : i === 1 ? "rotate-[2deg]" : "-rotate-[3deg]"} />
                    <p className="mt-2.5 truncate text-center text-[13px] font-semibold text-foreground">{displayLabel(e)}</p>
                    <p className="num truncate text-center text-xs font-bold text-up">+{fmtFee(e, lang)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {picker}
          {/* Ranking list, défilable à côté du podium sur ordinateur */}
          <div className="-mx-3 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto lg:pr-1">
            {entries.map((entry, idx) => {
              const top = entry.rank <= 3;
              const tone = top ? TONES[RANK_TONE[entry.rank - 1]] : null;
              return (
                <Link
                  key={entry.walletAddress}
                  href={`/profile/${entry.walletAddress}`}
                  style={{ "--delay": `${0.7 + Math.min(idx, 10) * 0.05}s` } as CSSProperties}
                  className="row-in flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-muted/50"
                >
                  <span className={`num w-6 shrink-0 text-center text-sm font-bold ${tone ? tone.text : "text-muted-foreground"}`}>
                    {entry.rank}
                  </span>
                  <Avatar entry={entry} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`truncate text-[15px] font-semibold ${tone ? tone.text : "text-foreground"}`}>
                        {displayLabel(entry)}
                      </span>
                      {top && <Crown className={`size-4 shrink-0 ${tone?.text ?? ""}`} />}
                    </div>
                  </div>
                  <span className="num shrink-0 text-right text-[15px] font-bold text-up">
                    +{fmtFee(entry, lang)}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
        </>
      )}

      <div className="mt-10 hidden lg:block"><PlatformStatsInline /></div>
    </main>
  );
}

/** Téléphone : un seul bouton « v » pour choisir le classement, la période et voir le total gagné sur la plateforme */
function MobilePicker({ board, setBoard, period, setPeriod }: { board: "creators" | "chill"; setBoard: (b: "creators" | "chill") => void; period: Period; setPeriod: (p: Period) => void }) {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  const label = board === "creators" ? tr("Fees earned") : tr("Chill your bag");
  const per = tr(PERIODS.find((p) => p.key === period)?.label ?? "All");
  return (
    <div className="mb-1 flex justify-end lg:hidden">
      <button onClick={() => setOpen(true)} className="flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13.5px] font-bold">
        {label} · {per}<ChevronDown className="size-4 text-muted-foreground" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[110] flex items-end bg-black/60" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[85dvh] w-full overflow-y-auto rounded-t-[26px] bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+18px)] pt-3">
            <div className="flex items-center justify-between">
              <p className="text-[17px] font-bold">{tr("Creator Leaderboard")}</p>
              <button onClick={() => setOpen(false)} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
            </div>
            <p className="mt-3 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Ranking")}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([["creators", tr("Fees earned")], ["chill", tr("Chill your bag")]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setBoard(k)} className={`h-11 rounded-2xl text-[14px] font-bold ${board === k ? "bg-foreground text-background" : "bg-muted text-foreground"}`}>{l}</button>
              ))}
            </div>
            <p className="mt-4 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Period")}</p>
            <div className="mt-2 flex gap-1.5">
              {PERIODS.map((p) => (
                <button key={p.key} onClick={() => setPeriod(p.key)} className={`h-10 flex-1 rounded-xl text-[13px] font-bold ${period === p.key ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{tr(p.label)}</button>
              ))}
            </div>
            <p className="mt-5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Total earned on the platform")}</p>
            <div className="mt-2"><PlatformStatsInline /></div>
            <button onClick={() => setOpen(false)} className="mt-5 h-12 w-full rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Show")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
