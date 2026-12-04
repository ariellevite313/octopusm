"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page d'une squad du hackathon : le projet, son équipe et ceux qui votent pour lui.
 * Voter (acheter le token du projet sur OM) fait rejoindre la squad et donne une part du prix si le projet gagne.
 * On peut afficher sa squad à côté de son nom et suivre tous les membres d'un coup.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Share2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { ChillBagsTab } from "@/components/terminal/chill-bags-tab";
import type { Squad } from "@/lib/hackathon/squad";
import { VoteSheet } from "./vote-sheet";
import { CATEGORY_LABEL, compact, usd0 } from "./use-hackathon";

const GRADIENTS = ["linear-gradient(135deg,#0d3b66,#2a9d8f 55%,#0b1d3a)", "linear-gradient(135deg,#3b1d6e,#7a4bd1 55%,#1a0f3a)", "linear-gradient(135deg,#0b3a53,#3fa7d6 55%,#0a1f33)", "linear-gradient(135deg,#4a1d3a,#c2548a 55%,#25101c)", "linear-gradient(135deg,#3a2f0b,#c9a227 55%,#1d1705)", "linear-gradient(135deg,#1c3b1f,#58a55c 55%,#0e1d10)"];
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
type Me = { wallet: string | null; member: boolean; role: string | null; pinned: boolean };

export function SquadView({ id }: { id: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [d, setD] = useState<{ squad: Squad; me: Me } | null | "none">(null);
  const [tab, setTab] = useState<"members" | "chill" | "about">("members");
  const [vote, setVote] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`/api/hackathon/squad/${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => setD(j?.squad ? j : "none")).catch(() => setD("none"));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // Après un vote : la squad est rechargée (le nouveau membre apparaît)
  useEffect(() => { const on = () => setTimeout(load, 4000); window.addEventListener("om-trade-recorded", on); return () => window.removeEventListener("om-trade-recorded", on); }, [load]);

  const act = async (action: "pin" | "unpin" | "follow_all") => {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setBusy(action);
    const r = await fetch(`/api/hackathon/squad/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).then((x) => x.json()).catch(() => ({ error: "Could not update right now" }));
    setBusy(null);
    if (r.error) { toast.error(tr(r.error)); return; }
    if (action === "follow_all") toast.success(tr("You follow {n} members", { n: r.followed ?? 0 }));
    else { toast.success(action === "pin" ? tr("Squad shown on your profile") : tr("Squad removed from your profile")); load(); }
  };
  const share = () => { const url = `${window.location.origin}/hackathon/squad/${id}`; if (navigator.share) void navigator.share({ url }).catch(() => {}); else void navigator.clipboard.writeText(url).then(() => toast.success(tr("Link copied"))); };

  if (d === null) return <div className="flex justify-center py-20"><Mirage className="size-6 text-muted-foreground" /></div>;
  if (d === "none") return <p className="py-20 text-center text-muted-foreground">{tr("Squad not found")}</p>;
  const { squad: s, me } = d;
  const r = s.row;
  const team = s.members.filter((m) => m.role !== "voter"), voters = s.members.filter((m) => m.role === "voter");

  return (
    <div className="mx-auto max-w-2xl">
      {/* Bannière */}
      <div className="relative h-36 overflow-hidden rounded-[28px] sm:h-44" style={{ background: GRADIENTS[hash(s.id) % GRADIENTS.length] }}>
        {r.logoUrl && <img src={r.logoUrl} alt="" className="absolute -right-6 -top-6 size-48 rotate-12 rounded-[40px] object-cover opacity-30 blur-[1px]" />}
        <Link href="/hackathon/projets" aria-label={tr("Back")} className="absolute left-3 top-3 flex size-10 items-center justify-center rounded-full bg-black/40 text-white"><ArrowLeft className="size-5" /></Link>
        <button onClick={share} aria-label={tr("Share")} className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full bg-black/40 text-white"><Share2 className="size-5" /></button>
      </div>

      <div className="-mt-12 flex items-end justify-between gap-3 px-2">
        <div className="relative">
          {r.logoUrl ? <img src={r.logoUrl} alt="" className="size-24 rounded-[26px] border-4 border-background object-cover" />
            : <span className="flex size-24 items-center justify-center rounded-[26px] border-4 border-background bg-muted text-2xl font-black">{s.name.slice(0, 2).toUpperCase()}</span>}
          <span className="font-squad absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-foreground px-2 py-0.5 text-[10px] text-background">SQUAD</span>
        </div>
        <div className="pb-1 pt-14 text-right">
          <p className="num text-[26px] font-extrabold leading-none">{compact(r.votes)} <span className="text-[14px] font-semibold text-muted-foreground">{tr("votes")}</span></p>
          <p className="mt-1 text-[13px] font-semibold text-muted-foreground">{r.graduated ? tr("Graduated") : tr("Rank {n}", { n: r.rank })}{r.prizeUsd ? ` · ${usd0(r.prizeUsd)}` : ""}</p>
        </div>
      </div>

      <h1 className="font-squad mt-4 px-2 text-[30px] leading-tight sm:text-[36px]">{s.name.toUpperCase()}</h1>
      <p className="mt-1 px-2 text-[14px] text-muted-foreground">{s.description}</p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-2 text-[14px]">
        <span><b>{s.members.length}</b> <span className="text-muted-foreground">{tr("Members")}</span></span>
        <span><b>{compact(r.holders)}</b> <span className="text-muted-foreground">{tr("holders")}</span></span>
        <span><b>${compact(r.volumeUsd)}</b> <span className="text-muted-foreground">{tr("Volume")}</span></span>
        <span className="text-muted-foreground">{tr(CATEGORY_LABEL[s.category] ?? s.category)}</span>
      </p>

      {/* Actions : rejoindre en votant, afficher sur son profil, suivre tous les membres */}
      <div className="mt-4 flex gap-2 px-2">
        {me.member && me.role === "voter" ? (
          <button onClick={() => setVote(true)} className="h-12 flex-1 rounded-full bg-muted text-[15px] font-bold">{tr("Add votes")}</button>
        ) : !me.member ? (
          <button onClick={() => setVote(true)} className="h-12 flex-1 rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Join by voting")}</button>
        ) : null}
        {me.member && (
          <button onClick={() => act(me.pinned ? "unpin" : "pin")} disabled={!!busy} className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-[15px] font-bold disabled:opacity-60 ${me.pinned ? "bg-muted" : "bg-foreground text-background"}`}>
            {busy === "pin" || busy === "unpin" ? <Mirage className="size-4" /> : me.pinned ? <Check className="size-4" /> : null}
            {me.pinned ? tr("On my profile") : tr("Show on my profile")}
          </button>
        )}
        <button onClick={() => act("follow_all")} disabled={!!busy} aria-label={tr("Follow all")} className="flex h-12 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[14px] font-bold disabled:opacity-60">
          {busy === "follow_all" ? <Mirage className="size-4" /> : <UserPlus className="size-4" />}{tr("Follow all")}
        </button>
      </div>

      {/* Onglets */}
      <div className="mt-5 flex border-b border-border px-2">
        {([["members", tr("Members")], ["chill", "Chill bags"], ["about", tr("About")]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`border-b-2 px-3 py-3 text-[15px] font-bold ${tab === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>{label}</button>
        ))}
      </div>
      <div className="px-2 pt-2">
        {tab === "members" && (
          <>
            <p className="mb-1 mt-3 text-[13px] font-bold text-muted-foreground">{tr("Team")}</p>
            {team.map((m) => <MemberRow key={m.wallet} m={m} tr={tr} />)}
            <p className="mb-1 mt-5 text-[13px] font-bold text-muted-foreground">{tr("Voters")} ({voters.length})</p>
            {voters.length ? voters.map((m, i) => <MemberRow key={m.wallet} m={m} rank={i + 1} tr={tr} />) : <p className="py-6 text-center text-sm text-muted-foreground">{tr("No voter yet. Be the first to join.")}</p>}
          </>
        )}
        {tab === "chill" && (r.mint ? <ChillBagsTab mint={r.mint} pool={r.trade.pool_address} network={r.trade.chain === "arc" ? "arc" : "solana"} mcapPerPrice={null} mcNow={r.trade.market_cap_usd} /> : <p className="py-8 text-center text-sm text-muted-foreground">{tr("No Chill bag on this token yet")}</p>)}
        {tab === "about" && (
          <div className="space-y-3 py-4 text-[14px]">
            <p>{s.description}</p>
            {s.siteUrl && <a href={s.siteUrl} target="_blank" rel="noopener noreferrer" className="block font-semibold underline">{s.siteUrl}</a>}
            {s.xHandle && <a href={`https://x.com/${s.xHandle.replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer" className="block font-semibold underline">@{s.xHandle.replace(/^@/, "")}</a>}
            {s.githubUrl && <a href={s.githubUrl} target="_blank" rel="noopener noreferrer" className="block font-semibold underline">GitHub</a>}
            {r.mint && <Link href={`/terminal?${r.trade.chain === "arc" ? "chain=arc&" : ""}mint=${r.mint}`} className="block font-semibold underline">{tr("Open in the Terminal")}</Link>}
          </div>
        )}
      </div>
      {vote && <VoteSheet row={r} onClose={() => { setVote(false); load(); }} />}
    </div>
  );
}

function MemberRow({ m, rank, tr }: { m: Squad["members"][number]; rank?: number; tr: (s: string, v?: Record<string, string | number>) => string }) {
  return (
    <Link href={`/profile/${m.wallet}`} className="flex items-center gap-3 py-2.5">
      {rank != null && <span className="num w-6 shrink-0 text-center text-[13px] font-bold text-muted-foreground">{rank}</span>}
      <img src={m.avatar} alt="" className="size-10 shrink-0 rounded-full object-cover" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[15px] font-bold">{m.name}</span>
          {m.role === "owner" && <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold">{tr("Owner")}</span>}
          {m.role === "team" && <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold">{tr("Team")}</span>}
        </span>
        <span className="block text-[12px] text-muted-foreground">{m.followers} {tr("followers")}</span>
      </span>
      {m.role === "voter" && (
        <span className="text-right">
          <span className="num block text-[14px] font-bold">{compact(m.votes)} {tr("votes")}</span>
          {m.gainUsd > 0 && <span className="num block text-[12px] font-semibold text-up">+{usd0(m.gainUsd)}</span>}
        </span>
      )}
    </Link>
  );
}
