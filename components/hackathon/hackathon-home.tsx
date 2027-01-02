"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { HACKATHON } from "@/lib/hackathon/config";
import { RULES } from "@/lib/hackathon/rules";
import { useT } from "@/lib/i18n";
import { useBoard, CATEGORY_LABEL } from "./use-hackathon";
import { ProjectCard } from "./project-card";

export function HackathonHome() {
  const { tr } = useT();
  const { data: board } = useBoard();
  const [cat, setCat] = useState("all");

  const cats = useMemo(() => ["all", "graduated", ...new Set((board?.rows ?? []).map((r) => r.category))], [board]);
  const rows = (board?.rows ?? []).filter((r) => cat === "all" || (cat === "graduated" ? r.graduated : r.category === cat));

  return (
    <div>
      <p className="text-[15px] text-muted-foreground">{HACKATHON.name} · {tr("Always open")}</p>
      <div className="mt-5 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <p className="num text-[clamp(56px,15vw,112px)] font-extrabold leading-none tracking-tight text-foreground">{RULES.rewardShareOfPlatformFees * 100}%</p>
          <p className="mt-3 max-w-xl text-[17px] text-foreground">{tr("Half of the fees your token brought to OM come back to your project, in USDC, when it graduates.")}</p>
          <p className="mt-3 text-[15px] text-muted-foreground">{tr("The hackathon is live. Apply, or back a project with your votes.")}</p>
        </div>
        <div className="flex w-full flex-col gap-3 lg:w-72">
          <Link href="/hackathon/candidater" className="flex h-12 items-center justify-center rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Apply")}</Link>
          <Link href="/hackathon/classement" className="flex h-12 items-center justify-center rounded-2xl bg-muted text-[15px] font-bold text-foreground hover:bg-muted/70">{tr("Vote")}</Link>
          <Link href="/launchpad/create" className="flex h-12 items-center justify-center rounded-2xl bg-muted text-[15px] font-bold text-foreground hover:bg-muted/70">{tr("Launch my token on OM")}</Link>
        </div>
      </div>

      <p className="mt-12 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{tr("Categories")}</p>
      <div className="mt-3 flex gap-5 overflow-x-auto text-[15px] [scrollbar-width:none]">
        {cats.map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`shrink-0 ${cat === c ? "font-bold text-foreground" : "font-medium text-muted-foreground hover:text-foreground"}`}>
            {c === "all" ? tr("All") : c === "graduated" ? tr("Graduated") : tr(CATEGORY_LABEL[c] ?? c)}
          </button>
        ))}
      </div>

      <p className="mt-9 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{tr("Registered projects")}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-[15px] text-muted-foreground">{board ? tr("No project yet. Be the first to apply.") : tr("Loading…")}</p>
      ) : (
        <div className="-mx-4 mt-4 flex gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">{rows.map((r) => <ProjectCard key={r.projectId} row={r} />)}</div>
      )}
      <Link href="/hackathon/classement" className="mt-6 inline-flex h-12 items-center justify-center rounded-2xl bg-muted px-6 text-[15px] font-bold text-foreground hover:bg-muted/70">{tr("See the full leaderboard")}</Link>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link href={HACKATHON.discord} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center rounded-2xl bg-muted px-5 text-[14px] font-bold text-foreground hover:bg-muted/70">Discord</Link>
        <Link href={HACKATHON.telegram} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center rounded-2xl bg-muted px-5 text-[14px] font-bold text-foreground hover:bg-muted/70">Telegram</Link>
      </div>
    </div>
  );
}
