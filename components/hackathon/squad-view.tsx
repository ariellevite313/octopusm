"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page d'une squad du hackathon : le projet, son équipe et ceux qui votent pour lui.
 * Voter (acheter le token du projet sur OM) fait rejoindre la squad et donne une part du prix si le projet gagne.
 * On peut afficher sa squad à côté de son nom et suivre tous les membres d'un coup.
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useState } from "react";
import { AdminRemove } from "@/components/admin/admin-remove";
import Link from "next/link";
import { ArrowLeft, Check, Share2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { ChillBagsTab } from "@/components/terminal/chill-bags-tab";
import type { Squad } from "@/lib/hackathon/squad";
import { VoteSheet } from "./vote-sheet";
import { CATEGORY_LABEL, compact, usd2 } from "./use-hackathon";

type Me = { wallet: string | null; member: boolean; role: string | null; pinned: boolean };

export function SquadView({ id }: { id: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [d, setD] = useState<{ squad: Squad; me: Me } | null | "none">(null);
  const [tab, setTab] = useState<"open" | "chill" | "members" | "about">("open");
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
  const followers = s.members.reduce((n, m) => n + m.followers, 0);
  const value = s.members.reduce((n, m) => n + m.votes, 0);
  const faces = s.members.slice(0, 5);

  return (
    // Pleine largeur comme une page de profil : bannière en haut, fiche arrondie qui la recouvre
    <div className="-mx-4 -mt-6 sm:mx-auto sm:mt-0 sm:max-w-xl">
      <div className="relative h-[200px] overflow-hidden bg-muted sm:rounded-t-[28px]">
        {r.logoUrl && <img src={r.logoUrl} alt="" className="size-full scale-110 object-cover" />}
        <span className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/40" />
        <Link href="/hackathon/projets" aria-label={tr("Back")} className="absolute left-4 top-4 flex size-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><ArrowLeft className="size-5" /></Link>
        <button onClick={share} aria-label={tr("Share")} className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><Share2 className="size-5" /></button>
      </div>

      <div className="relative -mt-6 rounded-t-[28px] bg-background px-4 pb-2 pt-4">
        {/* Carte du logo « SQUAD » à gauche, valeur de la squad à droite */}
        <div className="flex items-end justify-between gap-3">
          <div className="-mt-16 flex w-[112px] shrink-0 flex-col items-center rounded-[14px] bg-[#f6f1e3] p-1.5 pb-0.5 shadow-lg">
            {r.logoUrl ? <img src={r.logoUrl} alt="" className="aspect-square w-full rounded-[10px] object-cover" />
              : <span className="flex aspect-square w-full items-center justify-center rounded-[10px] bg-black/10 text-2xl font-black text-black">{s.name.slice(0, 2).toUpperCase()}</span>}
            <span className="font-squad py-0.5 text-[13px] text-black">SQUAD</span>
          </div>
          <div className="min-w-0 text-right">
            <p className="num truncate text-[28px] font-extrabold leading-none">${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="mt-2 flex items-center justify-end gap-1.5 text-[14px] font-semibold">
              {r.prizeUsd ? <span className="num text-up">+{usd2(r.prizeUsd)}</span> : null}
              <span className="num rounded-md bg-muted px-1.5 py-0.5 text-[13px]">{r.graduated ? tr("Graduated") : `#${r.rank}`}</span>
            </p>
          </div>
        </div>

        <h1 className="font-squad mt-4 text-[24px] leading-tight">{s.name.toUpperCase()}</h1>
        <p className="mt-1 text-[15px] leading-snug text-muted-foreground">{s.description}</p>
        <AdminRemove kind="hackathon" id={id} name={s.name} onDone={() => { window.location.href = "/hackathon/projets"; }} className="mt-3" />
        <p className="num mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
          <span>{s.members.length} <span className="text-muted-foreground">{tr("Members")}</span></span>
          <span>{compact(followers)} <span className="text-muted-foreground">{tr("Followers")}</span></span>
          <span>{compact(r.holders)} <span className="text-muted-foreground">{tr("Holders")}</span></span>
        </p>

        {/* Bouton principal : rejoindre en votant, ou afficher la squad sur son profil */}
        {!me.member ? r.prizeUsd ? (
          <p className="mt-4 text-[14px] text-muted-foreground">{tr("The reward is set: new votes no longer earn a share.")}</p>
        ) : (
          <button onClick={() => setVote(true)} className="mt-4 h-12 w-full rounded-2xl bg-muted text-[15px] font-bold text-up">{tr("Join by voting")}</button>
        ) : (
          <div className="mt-4 flex gap-2">
            <button onClick={() => act(me.pinned ? "unpin" : "pin")} disabled={!!busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-muted text-[15px] font-bold text-up disabled:opacity-60">
              {busy === "pin" || busy === "unpin" ? <Mirage className="size-4" /> : me.pinned ? <Check className="size-4" /> : null}
              {me.pinned ? tr("On my profile") : tr("Show on my profile")}
            </button>
            {me.role === "voter" && !r.prizeUsd && <button onClick={() => setVote(true)} className="h-12 flex-1 rounded-2xl bg-muted text-[15px] font-bold">{tr("Add votes")}</button>}
          </div>
        )}
      </div>

      {/* Onglets */}
      <div className="flex items-center border-b border-border px-2">
        {([["open", tr("Open")], ["chill", "Chill bags"], ["members", tr("Members")], ["about", tr("About")]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`border-b-2 px-3 py-3 text-[16px] font-bold ${tab === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>{label}</button>
        ))}
        {tab === "members" && (
          <button onClick={() => act("follow_all")} disabled={!!busy} className="ml-auto flex items-center gap-1.5 px-2 text-[14px] font-bold disabled:opacity-60">
            {busy === "follow_all" && <Mirage className="size-3.5" />}{tr("Follow all")}
          </button>
        )}
      </div>
      <div className="px-4 pt-1">
        {tab === "open" && (
          // Le token de la squad : ses membres qui le détiennent, la valeur des votes, la capitalisation
          <Link href={r.mint ? `/terminal?${r.trade.chain === "arc" ? "chain=arc&" : ""}mint=${r.mint}` : "#"} className="flex items-center gap-3 py-4">
            {r.logoUrl ? <img src={r.logoUrl} alt="" className="size-14 shrink-0 rounded-2xl object-cover" /> : <span className="size-14 shrink-0 rounded-2xl bg-muted" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[17px] font-bold">{r.name}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <span className="truncate">{r.ticker ?? ""}</span>
                <span className="flex shrink-0">{faces.map((m, i) => <img key={m.wallet} src={thumb(m.avatar, 20)} alt="" className="size-5 rounded-full object-cover ring-2 ring-background" style={{ marginLeft: i ? -6 : 0 }} />)}</span>
                {s.members.length > faces.length && <span className="shrink-0 text-[12px] font-bold text-foreground">{s.members.length - faces.length}+</span>}
              </span>
            </span>
            <span className="text-right">
              <span className="num block text-[17px] font-bold">${compact(value)}</span>
              {r.trade.market_cap_usd ? <span className="num block text-[13px] text-muted-foreground">MC ${compact(r.trade.market_cap_usd)}</span> : null}
            </span>
          </Link>
        )}
        {tab === "chill" && (r.mint ? <ChillBagsTab mint={r.mint} pool={r.trade.pool_address} network={r.trade.chain === "arc" ? "arc" : "solana"} mcapPerPrice={null} mcNow={r.trade.market_cap_usd} /> : <p className="py-8 text-center text-sm text-muted-foreground">{tr("No Chill bag on this token yet")}</p>)}
        {tab === "members" && (
          <>
            <div className="flex items-center justify-end py-3 text-[14px] font-bold text-muted-foreground">{tr("Votes")}</div>
            {team.map((m) => <MemberRow key={m.wallet} m={m} tr={tr} />)}
            {voters.map((m) => <MemberRow key={m.wallet} m={m} tr={tr} />)}
            {!voters.length && <p className="py-6 text-center text-sm text-muted-foreground">{tr("No voter yet. Be the first to join.")}</p>}
          </>
        )}
        {tab === "about" && (
          <div className="space-y-3 py-4 text-[15px]">
            <p>{s.description}</p>
            <p className="text-muted-foreground">{tr(CATEGORY_LABEL[s.category] ?? s.category)} · {compact(r.votes)} {tr("votes")} · ${compact(r.volumeUsd)} {tr("Volume")}</p>
            {s.siteUrl && <a href={s.siteUrl} target="_blank" rel="noopener noreferrer" className="block font-semibold underline">{s.siteUrl}</a>}
            {s.xHandle && <a href={`https://x.com/${s.xHandle.replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer" className="block font-semibold underline">@{s.xHandle.replace(/^@/, "")}</a>}
            {s.githubUrl && <a href={s.githubUrl} target="_blank" rel="noopener noreferrer" className="block font-semibold underline">GitHub</a>}
          </div>
        )}
      </div>
      {vote && <VoteSheet row={r} onClose={() => { setVote(false); load(); }} />}
    </div>
  );
}

/** Suivre / ne plus suivre un membre (bouton rond à droite de sa ligne) */
function FollowDot({ wallet }: { wallet: string }) {
  const { isAuthenticated } = useAuth();
  const [on, setOn] = useState(false);
  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    const r = await fetch("/api/follow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet }) }).then((x) => x.json()).catch(() => null);
    if (r && !r.error) setOn((v) => !v);
  };
  return (
    <button onClick={toggle} aria-label="Follow" className={`flex size-10 shrink-0 items-center justify-center rounded-full ${on ? "bg-foreground text-background" : "bg-muted text-foreground"}`}>
      {on ? <Check className="size-4" /> : <UserPlus className="size-4" />}
    </button>
  );
}

function MemberRow({ m, tr }: { m: Squad["members"][number]; tr: (s: string, v?: Record<string, string | number>) => string }) {
  return (
    <Link href={`/profile/${m.wallet}`} className="flex items-center gap-3 py-2.5">
      <img src={thumb(m.avatar, 52)} alt="" className="size-[52px] shrink-0 rounded-full object-cover ring-2 ring-border" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[16px] font-bold">{m.name}</span>
          {m.role !== "voter" && <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold">{tr(m.role === "owner" ? "Owner" : "Team")}</span>}
        </span>
        <span className="block text-[13px] text-muted-foreground">{m.followers} {tr("followers")}</span>
      </span>
      {m.role === "voter" && (
        <span className="text-right">
          <span className="num block text-[16px] font-bold">${compact(m.votes)}</span>
          {m.gainUsd > 0 && <span className="num block text-[12px] font-semibold text-up">+{usd2(m.gainUsd)}</span>}
        </span>
      )}
      <FollowDot wallet={m.wallet} />
    </Link>
  );
}
