"use client";
/* eslint-disable @next/next/no-img-element */
/** Liste des squads (autour d'un token) et bouton pour en créer une. */
import { useEffect, useState } from "react";
import { AdminRemove } from "@/components/admin/admin-remove";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import type { TokenSquad } from "@/lib/squads";

const compact = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : n.toFixed(n < 10 ? 2 : 0));

export function SquadsList() {
  const { tr } = useT();
  const [list, setList] = useState<TokenSquad[] | null>(null);
  useEffect(() => { fetch("/api/squads", { cache: "no-store" }).then((r) => r.json()).then((j) => setList(j.squads ?? [])).catch(() => setList([])); }, []);
  return (
    <div className="mx-auto max-w-xl pb-28">
      <div className="flex items-center gap-3 px-4 pt-3">
        <Link href="/" aria-label={tr("Back")} className="flex size-9 items-center justify-center rounded-full bg-muted/60"><ArrowLeft className="size-5" /></Link>
        <h1 className="font-squad flex-1 text-[22px]">SQUADS</h1>
        <Link href="/squads/new" className="flex h-10 items-center gap-1.5 rounded-full bg-foreground px-4 text-[14px] font-bold text-background"><Plus className="size-4" />{tr("Create a squad")}</Link>
      </div>
      <p className="px-4 pt-2 text-[14px] text-muted-foreground">{tr("Squads gather the holders of a token. Hold at least $1 of the token to join.")}</p>
      <div className="mt-3 divide-y divide-border border-y border-border">
        {list === null && <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>}
        {list?.length === 0 && <p className="px-6 py-12 text-center text-[15px] text-muted-foreground">{tr("No squad yet. Create the first one.")}</p>}
        {list?.map((q) => (
          <Link key={q.id} href={`/squads/${q.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40">
            {q.logo ? <img src={q.logo} alt="" className="size-12 shrink-0 rounded-2xl object-cover" /> : <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-muted font-bold">{q.name.slice(0, 2).toUpperCase()}</span>}
            <span className="min-w-0 flex-1">
              <span className="font-squad block truncate text-[15px]">{q.name.toUpperCase()}</span>
              <span className="block truncate text-[13px] text-muted-foreground">{q.symbol ? `$${q.symbol}` : ""} · {q.members} {tr("Members")}</span>
            </span>
            <span className="num text-[15px] font-bold">${compact(q.valueUsd)}</span>
            {/* Admins : retirer la squad */}
            <AdminRemove kind="squad" id={q.id} name={q.name} compact onDone={() => setList((l) => l?.filter((x) => x.id !== q.id) ?? l)} />
          </Link>
        ))}
      </div>
    </div>
  );
}
