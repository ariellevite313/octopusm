"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page d'une squad autour d'un token : même présentation que les squads du hackathon (bannière, carte SQUAD,
 * valeur détenue par les membres). On la rejoint en détenant au moins 1 $ du token.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Share2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { ChillBagsTab } from "@/components/terminal/chill-bags-tab";
import type { TokenSquad, TokenSquadMember } from "@/lib/squads";

type Data = { squad: TokenSquad; members: TokenSquadMember[]; me: { wallet: string | null; member: boolean; pinned: boolean } };
const compact = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : n.toFixed(n < 10 ? 2 : 0));

export function TokenSquadView({ id }: { id: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [d, setD] = useState<Data | null | "none">(null);
  const [tab, setTab] = useState<"members" | "chill" | "about">("members");
  const [busy, setBusy] = useState<string | null>(null);
  const [needToken, setNeedToken] = useState(false);

  const load = useCallback(() => {
    fetch(`/api/squads/${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => setD(j?.squad ? j : "none")).catch(() => setD("none"));
  }, [id]);
  useEffect(() => { load(); }, [load, isAuthenticated]);

  const act = async (action: "join" | "leave" | "pin" | "unpin" | "follow_all") => {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setBusy(action);
    const r = await fetch(`/api/squads/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).then((x) => x.json()).catch(() => ({ error: "Could not update right now" }));
    setBusy(null);
    if (r.error) { if (r.needToken) setNeedToken(true); toast.error(tr(r.error)); return; }
    if (action === "follow_all") toast.success(tr("You follow {n} members", { n: r.followed ?? 0 }));
    else if (action === "join") toast.success(tr("Welcome to the squad"));
    else if (action === "pin") toast.success(tr("Squad shown on your profile"));
    else if (action === "unpin") toast.success(tr("Squad removed from your profile"));
    load();
  };
  const share = () => { const url = `${window.location.origin}/squads/${id}`; if (navigator.share) void navigator.share({ url }).catch(() => {}); else void navigator.clipboard.writeText(url).then(() => toast.success(tr("Link copied"))); };

  if (d === null) return <div className="flex justify-center py-20"><Mirage className="size-6 text-muted-foreground" /></div>;
  if (d === "none") return <p className="py-20 text-center text-muted-foreground">{tr("Squad not found")}</p>;
  const { squad: s, members, me } = d;
  const followers = members.reduce((n, m) => n + m.followers, 0);
  const buy = `/terminal?mint=${s.mint}`;

  return (
    <div className="-mx-4 -mt-6 pb-28 sm:mx-auto sm:mt-0 sm:max-w-xl">
      <div className="relative h-[200px] overflow-hidden bg-muted sm:rounded-t-[28px]">
        {s.logo && <img src={s.logo} alt="" className="size-full scale-110 object-cover" />}
        <span className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/40" />
        <Link href="/squads" aria-label={tr("Back")} className="absolute left-4 top-4 flex size-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><ArrowLeft className="size-5" /></Link>
        <button onClick={share} aria-label={tr("Share")} className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><Share2 className="size-5" /></button>
      </div>

      <div className="relative -mt-6 rounded-t-[28px] bg-background px-4 pb-2 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div className="-mt-16 flex w-[112px] shrink-0 flex-col items-center rounded-[14px] bg-[#f6f1e3] p-1.5 pb-0.5 shadow-lg">
            {s.logo ? <img src={s.logo} alt="" className="aspect-square w-full rounded-[10px] object-cover" />
              : <span className="flex aspect-square w-full items-center justify-center rounded-[10px] bg-black/10 text-2xl font-black text-black">{s.name.slice(0, 2).toUpperCase()}</span>}
            <span className="font-squad py-0.5 text-[13px] text-black">SQUAD</span>
          </div>
          <div className="min-w-0 text-right">
            <p className="num truncate text-[28px] font-extrabold leading-none">${s.valueUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="mt-2 text-[13px] text-muted-foreground">{tr("Held by the members")}</p>
          </div>
        </div>

        <h1 className="font-squad mt-4 text-[24px] leading-tight">{s.name.toUpperCase()}</h1>
        {s.description && <p className="mt-1 text-[15px] leading-snug text-muted-foreground">{s.description}</p>}
        <p className="num mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
          <span>{members.length} <span className="text-muted-foreground">{tr("Members")}</span></span>
          <span>{compact(followers)} <span className="text-muted-foreground">{tr("Followers")}</span></span>
          {s.symbol && <Link href={buy} className="font-semibold">${s.symbol}</Link>}
        </p>

        {!me.member ? (
          <div className="mt-4 flex gap-2">
            <button onClick={() => act("join")} disabled={!!busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-foreground text-[15px] font-bold text-background disabled:opacity-60">
              {busy === "join" && <Mirage className="size-4" />}{tr("Join the squad")}
            </button>
            {(needToken || !isAuthenticated) && <Link href={buy} className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-muted text-[15px] font-bold">{tr("Buy {symbol}", { symbol: s.symbol ? `$${s.symbol}` : tr("the token") })}</Link>}
          </div>
        ) : (
          <div className="mt-4 flex gap-2">
            <button onClick={() => act(me.pinned ? "unpin" : "pin")} disabled={!!busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-muted text-[15px] font-bold disabled:opacity-60">
              {busy === "pin" || busy === "unpin" ? <Mirage className="size-4" /> : me.pinned ? <Check className="size-4" /> : null}
              {me.pinned ? tr("On my profile") : tr("Show on my profile")}
            </button>
            {me.wallet !== s.creator && <button onClick={() => act("leave")} disabled={!!busy} className="h-12 rounded-2xl border border-border px-5 text-[15px] font-bold disabled:opacity-60">{tr("Leave")}</button>}
          </div>
        )}
        <p className="mt-2 text-center text-[12px] text-muted-foreground">{tr("Sell all your tokens and you leave the squad. If the creator sells everything, control goes to the biggest holder.")}</p>
      </div>

      <div className="flex items-center border-b border-border px-2">
        {([["members", tr("Members")], ["chill", "Chill bags"], ["about", tr("About")]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`border-b-2 px-3 py-3 text-[16px] font-bold ${tab === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>{label}</button>
        ))}
        {tab === "members" && (
          <button onClick={() => act("follow_all")} disabled={!!busy} className="ml-auto flex items-center gap-1.5 px-2 text-[14px] font-bold disabled:opacity-60">
            {busy === "follow_all" && <Mirage className="size-3.5" />}{tr("Follow all")}
          </button>
        )}
      </div>
      <div className="px-4 pt-1">
        {tab === "members" && (
          <>
            <div className="flex items-center justify-end py-3 text-[14px] font-bold text-muted-foreground">{tr("Holding")}</div>
            {members.map((m) => (
              <Link key={m.wallet} href={`/profile/${m.wallet}`} className="flex items-center gap-3 py-2.5">
                <img src={m.avatar} alt="" className="size-[52px] shrink-0 rounded-full object-cover ring-2 ring-border" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[16px] font-bold">{m.name}</span>
                    {m.creator && <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold">{tr("Creator")}</span>}
                  </span>
                  <span className="block text-[13px] text-muted-foreground">{m.followers} {tr("followers")}</span>
                </span>
                <span className="num text-[16px] font-bold">${compact(m.heldUsd)}</span>
                <FollowDot wallet={m.wallet} />
              </Link>
            ))}
          </>
        )}
        {tab === "chill" && <ChillBagsTab mint={s.mint} pool={null} network="solana" mcapPerPrice={null} mcNow={null} />}
        {tab === "about" && (
          <div className="space-y-3 py-4 text-[15px]">
            {s.description && <p>{s.description}</p>}
            <Link href={buy} className="flex items-center gap-3 rounded-2xl bg-muted/50 p-3">
              {s.logo ? <img src={s.logo} alt="" className="size-10 rounded-xl object-cover" /> : <span className="size-10 rounded-xl bg-muted" />}
              <span className="min-w-0 flex-1"><span className="block font-bold">{s.symbol ? `$${s.symbol}` : s.mint.slice(0, 6)}</span><span className="block truncate text-[12px] text-muted-foreground">{s.mint}</span></span>
              <span className="text-[14px] font-bold">{tr("Trade")}</span>
            </Link>
            <p className="text-muted-foreground">{tr("Created on {d}", { d: new Date(s.created_at).toLocaleDateString() })}</p>
          </div>
        )}
      </div>
    </div>
  );
}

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
