"use client";

/** Profil : bouton « View stats » (feuille des chiffres et des gains) et bouton « Message » (messagerie privée). */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { BarChart3, X } from "lucide-react";
import { fmt } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { useIsMine } from "@/components/profile/profile-social";

export type ProfileStats = {
  rounds: number; winRate: number; omero: number; rank: number | null;
  earnedUsd: number; predictionUsd: number; launchpadUsd: number; marketFeesUsd: number; openCount: number; openStakeUsd: number;
};

export function ViewStatsButton({ stats, variant = "pill" }: { stats: ProfileStats; variant?: "pill" | "row" }) {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  const cell = (label: string, value: string, tone?: string) => (
    <div className="rounded-2xl bg-muted/60 px-4 py-3">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className={`num mt-0.5 text-[20px] font-extrabold ${tone ?? "text-foreground"}`}>{value}</p>
    </div>
  );
  return (
    <>
      <button onClick={() => setOpen(true)} className={variant === "row"
        ? "mb-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-muted text-[15px] font-bold text-foreground transition-colors hover:bg-muted/70"
        : "flex h-11 items-center gap-2 rounded-full border border-border px-4 text-[14px] font-bold text-foreground transition-colors hover:bg-muted"}>
        <BarChart3 className="size-4" />{tr("View stats")}
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-[28px] border border-border bg-card p-5 pb-8 sm:rounded-[28px]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[20px] font-extrabold">{tr("Stats")}</h2>
              <button onClick={() => setOpen(false)} aria-label={tr("Close")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {cell(tr("Total earned"), `$${fmt(stats.earnedUsd)}`, "text-up")}
              {cell(tr("Win rate"), `${stats.winRate}%`)}
              {cell(tr("Rounds"), String(stats.rounds))}
              {cell("OMERO", fmt(stats.omero, 0))}
              {stats.rank ? cell(tr("Rank"), `#${stats.rank}`) : null}
              {stats.openCount > 0 ? cell(tr("Open positions"), `${stats.openCount} · $${fmt(stats.openStakeUsd)}`) : null}
            </div>
            {(stats.predictionUsd > 0 || stats.launchpadUsd > 0 || stats.marketFeesUsd > 0) && (
              <div className="num mt-4 space-y-1 text-[13px] text-muted-foreground">
                {stats.predictionUsd > 0 && <p>{tr("Predictions: ${amount}", { amount: fmt(stats.predictionUsd) })}</p>}
                {stats.launchpadUsd > 0 && <p>{tr("Launchpad fees: ${amount}", { amount: fmt(stats.launchpadUsd) })}</p>}
                {stats.marketFeesUsd > 0 && <p>{tr("Market creator fees: ${amount}", { amount: fmt(stats.marketFeesUsd) })}</p>}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export function MessageButton({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const mine = useIsMine(wallet);
  if (mine) return null;
  return (
    <button
      onClick={() => { if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; } router.push(`/messages/${encodeURIComponent(wallet)}`); }}
      className="flex-1 rounded-full bg-muted px-5 py-2.5 text-sm font-bold text-foreground transition-colors hover:bg-muted/70"
    >
      {tr("Message")}
    </button>
  );
}
