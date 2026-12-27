"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page d'une squad autour d'un token : même présentation que les squads du hackathon (bannière, carte SQUAD,
 * valeur détenue par les membres). On la rejoint en détenant au moins 1 $ du token.
 */
import { thumb } from "@/lib/thumb";
import { useCrop } from "@/components/shared/use-crop";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminRemove } from "@/components/admin/admin-remove";
import Link from "next/link";
import { ArrowLeft, Camera, Check, Pencil, Share2, UserPlus, X } from "lucide-react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { ChillBagsTab } from "@/components/terminal/chill-bags-tab";
import { ShareSheet, POST_PERKS } from "@/components/shared/share-sheet";
import type { TokenSquad, TokenSquadMember } from "@/lib/squads";

type Data = { squad: TokenSquad; members: TokenSquadMember[]; me: { wallet: string | null; member: boolean; pinned: boolean } };
const compact = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(Math.round(n)));

export function TokenSquadView({ id }: { id: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [d, setD] = useState<Data | null | "none">(null);
  const [tab, setTab] = useState<"members" | "chill" | "about">("members");
  const [busy, setBusy] = useState<string | null>(null);
  const [needToken, setNeedToken] = useState(false);
  const [edit, setEdit] = useState(false);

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
  // Partage : carte image propre à la squad (bannière, carte SQUAD, membres) avec le code de parrainage
  const [sharing, setSharing] = useState(false);
  const share = () => setSharing(true);

  if (d === null) return <div className="flex justify-center py-20"><Mirage className="size-6 text-muted-foreground" /></div>;
  if (d === "none") return <p className="py-20 text-center text-muted-foreground">{tr("Squad not found")}</p>;
  const { squad: s, members, me } = d;
  const followers = members.reduce((n, m) => n + m.followers, 0);
  const buy = `/terminal?mint=${s.mint}`;

  const mine = !!me.wallet && me.wallet === s.creator;
  return (
    <div className="pb-28 sm:mx-auto sm:max-w-xl">
      {/* Bannière (celle de la squad, sinon le logo flouté), retour et partage posés dessus */}
      <div className="relative h-[calc(150px+env(safe-area-inset-top))] overflow-hidden bg-muted">
        {s.banner ? <img src={s.banner} alt="" className="size-full object-cover" />
          : s.logo ? <img src={s.logo} alt="" className="size-full scale-125 object-cover blur-[2px]" /> : null}
        <span className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/30" />
        <Link href="/leaderboard" aria-label={tr("Back")} className="absolute left-3 top-[calc(env(safe-area-inset-top)+10px)] flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><ArrowLeft className="size-5" /></Link>
        <button onClick={share} aria-label={tr("Share")} className="absolute right-3 top-[calc(env(safe-area-inset-top)+10px)] flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><Share2 className="size-5" /></button>
      </div>

      <div className="relative -mt-5 rounded-t-[24px] bg-background px-4 pb-2 pt-3">
        <div className="flex items-end justify-between gap-3">
          <div className="-mt-12 flex w-[86px] shrink-0 flex-col items-center rounded-[12px] bg-[#f6f1e3] p-1 pb-0 shadow-lg">
            {s.logo ? <img src={s.logo} alt="" className="aspect-square w-full rounded-[9px] object-cover" />
              : <span className="flex aspect-square w-full items-center justify-center rounded-[9px] bg-black/10 text-xl font-black text-black">{s.name.slice(0, 2).toUpperCase()}</span>}
            <span className="font-squad py-0.5 text-[10.5px] text-black">SQUAD</span>
          </div>
          <div className="min-w-0 text-right">
            <p className="num truncate text-[24px] font-extrabold leading-none">${s.valueUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">{tr("Held by the members")}</p>
          </div>
        </div>

        <h1 className="font-squad mt-3 text-[20px] leading-tight">{s.name.toUpperCase()}</h1>
        {s.description && <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{s.description}</p>}
        <AdminRemove kind="squad" id={id} name={s.name} onDone={() => { window.location.href = "/squads"; }} className="mt-3" />
        <p className="num mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
          <span>{members.length} <span className="text-muted-foreground">{tr("Members")}</span></span>
          <span>{compact(followers)} <span className="text-muted-foreground">{tr("Followers")}</span></span>
          {s.symbol && <Link href={buy} className="font-semibold">${s.symbol}</Link>}
        </p>

        {!me.member ? (
          <div className="mt-3.5 flex gap-2">
            <button onClick={() => act("join")} disabled={!!busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-60">
              {busy === "join" && <Mirage className="size-4" />}{tr("Join the squad")}
            </button>
            {(needToken || !isAuthenticated) && <Link href={buy} className="flex h-11 flex-1 items-center justify-center rounded-full bg-muted text-[15px] font-bold">{tr("Buy {symbol}", { symbol: s.symbol ? `$${s.symbol}` : tr("the token") })}</Link>}
          </div>
        ) : (
          <div className="mt-3.5 flex gap-2">
            {mine && <button onClick={() => setEdit(true)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border text-[15px] font-bold"><Pencil className="size-4" />{tr("Edit squad")}</button>}
            <button onClick={() => act(me.pinned ? "unpin" : "pin")} disabled={!!busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-muted text-[15px] font-bold disabled:opacity-60">
              {busy === "pin" || busy === "unpin" ? <Mirage className="size-4" /> : me.pinned ? <Check className="size-4" /> : null}
              {me.pinned ? tr("On my profile") : tr("Show on my profile")}
            </button>
            {!mine && <button onClick={() => act("leave")} disabled={!!busy} className="h-11 rounded-full border border-border px-5 text-[15px] font-bold disabled:opacity-60">{tr("Leave")}</button>}
          </div>
        )}
      </div>
      <ShareSheet open={sharing} onClose={() => setSharing(false)} images={[`/api/og/squad/${s.id}`]} portrait withRef fileName="omdot-squad.png"
        url={`/squads/${s.id}`} text={tr("Join the {name} squad on OMdotfun", { name: s.name })} perks={POST_PERKS} feed={false} />
      {edit && <SquadEditSheet squad={s} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} />}

      <div className="flex items-center border-b border-border px-2 pt-2">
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
                <img src={thumb(m.avatar, 52)} alt="" className="size-[52px] shrink-0 rounded-full object-cover ring-2 ring-border" />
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

/** Modification de la squad par son créateur : bannière, logo, nom et description */
function SquadEditSheet({ squad, onClose, onSaved }: { squad: TokenSquad; onClose: () => void; onSaved: () => void }) {
  const { tr } = useT();
  const [name, setName] = useState(squad.name);
  const [desc, setDesc] = useState(squad.description ?? "");
  const [logo, setLogo] = useState<File | null>(null);
  const [banner, setBanner] = useState<File | "remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const logoPrev = useMemo(() => (logo ? URL.createObjectURL(logo) : null), [logo]);
  const bannerPrev = useMemo(() => (banner && banner !== "remove" ? URL.createObjectURL(banner) : null), [banner]);
  const logoUrl = logoPrev ?? squad.logo;
  const bannerUrl = banner === "remove" ? null : bannerPrev ?? squad.banner ?? null;
  // L'image choisie est d'abord recadrée (logo carré, bannière 3:1)
  const { crop, cropper } = useCrop();
  const pick = (set: (f: File) => void, aspect = 1) => async (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const c = await crop(f, { aspect }); if (c) set(c); };

  async function save() {
    setBusy(true);
    const fd = new FormData();
    if (name.trim() !== squad.name) fd.append("name", name.trim());
    if (desc !== (squad.description ?? "")) fd.append("description", desc);
    if (logo) fd.append("logo", logo);
    if (banner) fd.append("banner", banner);
    const r = await fetch(`/api/squads/${squad.id}`, { method: "PATCH", body: fd }).then((x) => x.json()).catch(() => ({ error: "Could not update right now" }));
    setBusy(false);
    if (r.error) { toast.error(tr(r.error)); return; }
    toast.success(tr("Squad updated"));
    onSaved();
  }

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] bg-background pb-[calc(env(safe-area-inset-bottom)+16px)] sm:rounded-[26px]">
        {cropper}
        <div className="flex items-center justify-between px-4 py-3">
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
          <p className="text-[16px] font-bold">{tr("Edit squad")}</p>
          <button onClick={save} disabled={busy || !name.trim()} className="flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-[14px] font-bold text-background disabled:opacity-50">{busy && <Mirage className="size-3.5" />}{tr("Save")}</button>
        </div>
        <div className="relative mb-12">
          <label className="relative block aspect-[3/1] w-full cursor-pointer overflow-hidden bg-muted">
            {bannerUrl && <img src={bannerUrl} alt="" className="size-full object-cover" />}
            <span className="absolute inset-0 flex items-center justify-center gap-3 bg-black/25">
              <span className="flex size-11 items-center justify-center rounded-full bg-black/55 text-white"><Camera className="size-5" /></span>
            </span>
            <input type="file" accept="image/*" className="hidden" onChange={pick((f) => setBanner(f), 3)} />
          </label>
          {bannerUrl && <button onClick={() => setBanner("remove")} aria-label={tr("Remove banner")} className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-black/55 text-white"><X className="size-4" /></button>}
          <label className="absolute -bottom-10 left-4 block size-20 cursor-pointer overflow-hidden rounded-[14px] bg-[#f6f1e3] p-1 ring-4 ring-background">
            {logoUrl ? <img src={logoUrl} alt="" className="size-full rounded-[10px] object-cover" /> : <span className="block size-full rounded-[10px] bg-black/10" />}
            <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white"><Camera className="size-5" /></span>
            <input type="file" accept="image/*" className="hidden" onChange={pick((f) => setLogo(f))} />
          </label>
        </div>
        <div className="space-y-3 px-4">
          <label className="block">
            <span className="text-[13px] font-semibold text-muted-foreground">{tr("Name")}</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} className="mt-1 h-11 w-full rounded-xl bg-muted px-3.5 text-[16px] outline-none" />
          </label>
          <label className="block">
            <span className="text-[13px] font-semibold text-muted-foreground">{tr("Description")}</span>
            <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 200))} rows={3} className="mt-1 w-full resize-none rounded-xl bg-muted px-3.5 py-2.5 text-[16px] outline-none" />
          </label>
        </div>
      </div>
    </div>,
    document.body,
  );
}
