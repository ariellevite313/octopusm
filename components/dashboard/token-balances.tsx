"use client";

import { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import { ChevronDown, ArrowUpRight } from "lucide-react";
import type { TokenActivity, OctoActivity, TokenStats, OctoStats } from "@/services/dashboard-service";
import { WithdrawModal } from "@/components/dashboard/withdraw-modal";
import { createClient } from "@/lib/supabase/client";
import { useT, Rich } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import { T, LOCALES } from "@/lib/i18n-mark";

// ─── Formatters ───────────────────────────────────────────────────────────────

function fmtUsdc(n: number, lang: Lang) {
  return n.toLocaleString(LOCALES[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtClt(n: number, lang: Lang) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString(LOCALES[lang]);
}

function fmtDate(iso: string, lang: Lang) {
  return new Date(iso).toLocaleDateString(LOCALES[lang], { month: "short", day: "numeric" });
}

// ─── Stat box ─────────────────────────────────────────────────────────────────

function StatBox({ label, value, variant = "neutral" }: {
  label: string;
  value: string;
  variant?: "neutral" | "gain" | "loss";
}) {
  const { tr } = useT();
  const color =
    variant === "gain" ? "text-up" :
    variant === "loss" ? "text-down" :
    "text-foreground";
  return (
    <div className="rounded-2xl bg-card px-3 py-3 text-center">
      <p className="text-[13px] font-semibold text-muted-foreground">{tr(label)}</p>
      <p className={`num mt-1 text-base font-bold ${color}`}>{value}</p>
    </div>
  );
}

// ─── Activity row ─────────────────────────────────────────────────────────────

function ActivityRow({ label, sub, amount, date, direction = "in" }: {
  label: string;
  sub: string;
  amount: string;
  date: string;
  direction?: "in" | "out";
}) {
  const isOut = direction === "out";
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-border last:border-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`size-2 rounded-full shrink-0 ${isOut ? "bg-red-400" : "bg-emerald-500"}`} />
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground truncate">{label}</p>
          {sub && <p className="text-[10px] text-muted-foreground truncate">{sub}</p>}
        </div>
      </div>
      <div className="shrink-0 text-right ml-3">
        <p className={`text-xs font-semibold ${isOut ? "text-red-500 dark:text-red-400" : "text-up"}`}>
          {amount}
        </p>
        <p className="text-[10px] text-muted-foreground">{date}</p>
      </div>
    </div>
  );
}

// ─── USDC accordion ───────────────────────────────────────────────────────────

function UsdcDropdown({ stats, activity, balance, onWithdraw }: {
  /** absent : pas de bouton de retrait (le retrait passe par « Réclamer » du dashboard) */
  stats: TokenStats;
  activity: TokenActivity[];
  balance: number;
  onWithdraw?: () => void;
}) {
  const { tr, lang } = useT();
  return (
    <div className="border-t border-border bg-muted/30 px-4 py-4 space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatBox label={T("Volume")}     value={`$${fmtUsdc(stats.volume, lang)}`} />
        <StatBox label={T("Total wins")}  value={`+$${fmtUsdc(stats.gains, lang)}`}  variant="gain" />
        <StatBox label={T("Total losses")} value={`-$${fmtUsdc(stats.losses, lang)}`} variant="loss" />
      </div>
      {activity.length > 0 ? (
        <div>
          <p className="mb-1 text-[13px] font-semibold text-muted-foreground">
            {tr("Recent activity")}
          </p>
          <div className="max-h-[240px] overflow-y-auto">
            {activity.slice(0, 8).map((a) => (
              <ActivityRow
                key={a.id}
                label={a.label}
                sub={a.sub}
                amount={a.direction === "out" ? `-$${fmtUsdc(a.amount, lang)}` : `+$${fmtUsdc(a.amount, lang)}`}
                date={fmtDate(a.created_at, lang)}
                direction={a.direction}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{tr("No activity yet.")}</p>
      )}
      {!onWithdraw ? null : balance >= 2 ? (
        <button
          type="button"
          onClick={onWithdraw}
          className="flex w-full items-center justify-center gap-1.5 rounded-[14px] bg-foreground py-3 text-sm font-bold text-background hover:opacity-90 transition-colors btn-primary"
        >
          <ArrowUpRight className="size-4" />
          {tr("Withdraw USDC")}
        </button>
      ) : balance > 0 ? (
        <p className="text-center text-xs text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground">
          <Rich>{tr("Minimum withdrawal: <b>$2.00 USDC</b>")}</Rich>
        </p>
      ) : null}
    </div>
  );
}

// ─── CLT accordion ────────────────────────────────────────────────────────────

function CltDropdown({ stats, activity, balance, onWithdraw }: {
  stats: TokenStats;
  activity: TokenActivity[];
  balance: number;
  onWithdraw?: () => void;
}) {
  const { tr, lang } = useT();
  return (
    <div className="border-t border-border bg-muted/30 px-4 py-4 space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatBox label={T("Volume")}      value={fmtClt(stats.volume, lang)} />
        <StatBox label={T("Total wins")}  value={`+${fmtClt(stats.gains, lang)}`}  variant="gain" />
        <StatBox label={T("Total losses")} value={`-${fmtClt(stats.losses, lang)}`} variant="loss" />
      </div>
      {activity.length > 0 ? (
        <div>
          <p className="mb-1 text-[13px] font-semibold text-muted-foreground">
            {tr("Recent activity")}
          </p>
          <div className="max-h-[240px] overflow-y-auto">
            {activity.slice(0, 8).map((a) => (
              <ActivityRow
                key={a.id}
                label={a.label}
                sub={a.sub}
                amount={a.direction === "out" ? `-${fmtClt(a.amount, lang)} CLT` : `+${fmtClt(a.amount, lang)} CLT`}
                date={fmtDate(a.created_at, lang)}
                direction={a.direction}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{tr("No activity yet.")}</p>
      )}
      {!onWithdraw ? null : balance >= 500_000 ? (
        <button
          type="button"
          onClick={onWithdraw}
          className="flex w-full items-center justify-center gap-1.5 rounded-[14px] bg-violet-600 py-3 text-sm font-bold text-white hover:bg-violet-500 transition-colors"
        >
          <ArrowUpRight className="size-4" />
          {tr("Withdraw CLT")}
        </button>
      ) : balance > 0 ? (
        <p className="text-center text-xs text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground">
          <Rich>{tr("Minimum withdrawal: <b>500K CLT</b>")}</Rich>
        </p>
      ) : null}
    </div>
  );
}

// ─── OCTO accordion ───────────────────────────────────────────────────────────

function OctoDropdown({ stats, activity }: {
  stats: OctoStats;
  activity: OctoActivity[];
}) {
  const { tr, lang } = useT();
  return (
    <div className="border-t border-border bg-muted/30 px-4 py-4 space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatBox label={T("Referrals")}   value={`+${stats.referral.toLocaleString(LOCALES[lang])}`} variant="gain" />
        <StatBox label={T("Predictions")} value={`+${stats.bet.toLocaleString(LOCALES[lang])}`}      variant="gain" />
        <StatBox label={T("Tasks")}       value={`+${stats.task.toLocaleString(LOCALES[lang])}`}      variant="gain" />
      </div>
      {activity.length > 0 ? (
        <div>
          <p className="mb-1 text-[13px] font-semibold text-muted-foreground">
            {tr("Recent activity")}
          </p>
          <div className="max-h-[240px] overflow-y-auto">
            {activity.slice(0, 8).map((a) => (
              <ActivityRow
                key={a.id}
                label={a.label}
                sub={a.sub}
                amount={`+${a.amount.toLocaleString(LOCALES[lang])} OMERO`}
                date={fmtDate(a.created_at, lang)}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{tr("No activity yet.")}</p>
      )}
      <p className="text-[10px] text-muted-foreground">
        {tr("OMERO points are non-transferable, they reflect your platform rank.")}
      </p>
    </div>
  );
}

// ─── Token row ────────────────────────────────────────────────────────────────

function TokenRow({
  logo, name, symbol, balance, open, onToggle, children,
}: {
  logo: string;
  name: string;
  symbol: string;
  balance: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3.5 px-4 py-4 hover:bg-muted/40 transition-colors text-left"
      >
        <div className="size-12 shrink-0 rounded-full overflow-hidden bg-muted">
          <Image src={logo} alt={symbol} width={48} height={48} className="size-12 object-cover" unoptimized />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-base font-bold text-foreground leading-tight">{name}</p>
          <p className="text-[13px] text-muted-foreground">{symbol}</p>
        </div>
        <p className="num text-lg font-bold text-foreground shrink-0">{balance}</p>
        <ChevronDown
          className={`size-4 text-muted-foreground transition-transform duration-200 shrink-0 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && children}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function TokenBalances({
  usdcBalance: initialUsdcBalance,
  cltBalance: initialCltBalance,
  octoBalance: initialOctoBalance,
  usdcStats,
  cltStats,
  octoStats,
  usdcActivity: initialUsdcActivity,
  cltActivity: initialCltActivity,
  octoActivity: initialOctoActivity,
  withdraw = true,
}: {
  /** false : soldes et historique seulement, sans bouton de retrait */
  withdraw?: boolean;
  usdcBalance: number;
  cltBalance: number;
  octoBalance: number;
  usdcStats: TokenStats;
  cltStats: TokenStats;
  octoStats: OctoStats;
  usdcActivity: TokenActivity[];
  cltActivity: TokenActivity[];
  octoActivity: OctoActivity[];
}) {
  const { lang, tr } = useT();
  const [open, setOpen] = useState<"usdc" | "clt" | "octo" | null>(null);
  const [withdrawToken, setWithdrawToken] = useState<"usdc" | "clawdtrust" | null>(null);
  const [usdcBalance, setUsdcBalance]     = useState(initialUsdcBalance);
  const [cltBalance, setCltBalance]       = useState(initialCltBalance);
  const [octoBalance, setOctoBalance]     = useState(initialOctoBalance);
  const [usdcActivity, setUsdcActivity]   = useState<TokenActivity[]>(initialUsdcActivity);
  const [cltActivity, setCltActivity]     = useState<TokenActivity[]>(initialCltActivity);
  const [octoActivity, setOctoActivity]   = useState<OctoActivity[]>(initialOctoActivity);

  const toggle = (tok: "usdc" | "clt" | "octo") =>
    setOpen((prev) => (prev === tok ? null : tok));

  // Re-fetch balances from the API
  const refreshBalances = useCallback(async () => {
    try {
      const res = await fetch("/api/balance");
      if (!res.ok) return;
      const { usdcBalance: u, cltBalance: c, octoBalance: o } = await res.json() as {
        usdcBalance: number;
        cltBalance: number;
        octoBalance: number;
      };
      setUsdcBalance(u);
      setCltBalance(c);
      setOctoBalance(o);
    } catch {
      // silent, stale values remain
    }
  }, []);

  // Re-fetch activity list from the API (wins + commissions + withdrawals)
  const refreshActivity = useCallback(async () => {
    try {
      const res = await fetch("/api/activity");
      if (!res.ok) return;
      const { usdcActivity: ua, cltActivity: ca } = await res.json() as {
        usdcActivity: TokenActivity[];
        cltActivity: TokenActivity[];
      };
      setUsdcActivity(ua);
      setCltActivity(ca);
    } catch {
      // silent, stale values remain
    }
  }, []);

  // Re-fetch OCTO balance + activity
  const refreshOcto = useCallback(async () => {
    try {
      const [balRes, actRes] = await Promise.all([
        fetch("/api/balance"),
        fetch("/api/activity"),
      ]);
      if (balRes.ok) {
        const { octoBalance: o } = await balRes.json() as { octoBalance: number };
        setOctoBalance(o);
      }
      if (actRes.ok) {
        const { octoActivity: oa } = await actRes.json() as { octoActivity: OctoActivity[] };
        if (oa) setOctoActivity(oa);
      }
    } catch {
      // silent
    }
  }, []);

  // Refresh both balance and activity together
  const refreshAll = useCallback(() => {
    void refreshBalances();
    void refreshActivity();
  }, [refreshBalances, refreshActivity]);

  // Supabase Realtime: listen for bet resolutions, withdrawals and OCTO awards
  useEffect(() => {
    const sb = createClient();
    const channel = sb
      .channel("balance-and-activity-updates")
      // Withdrawal changes (any status: pending/approved/paid/rejected)
      .on("postgres_changes" as const, { event: "INSERT", schema: "public", table: "withdrawal_requests" }, refreshAll)
      .on("postgres_changes" as const, { event: "UPDATE", schema: "public", table: "withdrawal_requests" }, refreshAll)
      .on("postgres_changes" as const, { event: "DELETE", schema: "public", table: "withdrawal_requests" }, refreshAll)
      // Up/Down bets: status flips to "won" when market resolves → payout credited
      .on("postgres_changes" as const, { event: "UPDATE", schema: "public", table: "updown_bets" }, refreshAll)
      // Pool bets: payout_amount is set automatically when admin resolves the market
      .on("postgres_changes" as const, { event: "UPDATE", schema: "public", table: "mutuel_bets" }, refreshAll)
      // OCTO: new transaction inserted when a bet is placed
      .on("postgres_changes" as const, { event: "INSERT", schema: "public", table: "octo_transactions" }, refreshOcto)
      .subscribe();

    return () => { void sb.removeChannel(channel); };
  }, [refreshAll, refreshOcto]);

  return (
    <>
      <div className="rounded-[22px] border border-border bg-card overflow-hidden divide-y divide-border">
        <TokenRow
          logo="/usdc-coin.png"
          name="USD Coin"
          symbol="USDC"
          balance={`$${fmtUsdc(usdcBalance, lang)}`}
          open={open === "usdc"}
          onToggle={() => toggle("usdc")}
        >
          <UsdcDropdown
            stats={usdcStats}
            activity={usdcActivity}
            balance={usdcBalance}
            onWithdraw={withdraw ? () => setWithdrawToken("usdc") : undefined}
          />
        </TokenRow>

        {/* Ancien token CLT (Bags) : seulement s'il reste un solde à retirer */}
        {cltBalance > 0 && (
        <TokenRow
          logo="/clawdtrust-coin.png"
          name={tr("Old CLT")}
          symbol="CLT"
          balance={fmtClt(cltBalance, lang)}
          open={open === "clt"}
          onToggle={() => toggle("clt")}
        >
          <CltDropdown
            stats={cltStats}
            activity={cltActivity}
            balance={cltBalance}
            onWithdraw={withdraw ? () => setWithdrawToken("clawdtrust") : undefined}
          />
        </TokenRow>
        )}

        <TokenRow
          logo="/octo-coin.png"
          name="OMERO"
          symbol="OMERO"
          balance={octoBalance.toLocaleString(LOCALES[lang])}
          open={open === "octo"}
          onToggle={() => toggle("octo")}
        >
          <OctoDropdown stats={octoStats} activity={octoActivity} />
        </TokenRow>
      </div>

      {withdrawToken && (
        <WithdrawModal
          token={withdrawToken}
          balance={withdrawToken === "usdc" ? usdcBalance : cltBalance}
          onClose={() => { setWithdrawToken(null); refreshAll(); }}
        />
      )}
    </>
  );
}
