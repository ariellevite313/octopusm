"use client";

/**
 * Fiche d'un groupe ou d'une chaîne, comme Telegram :
 * grande photo, nom, membres ; boutons Lien / Quitter ; description et lien d'invitation ;
 * onglets Membres (Créateur / Admin, « en ligne », « vu à »), GIF et Liens.
 * Le créateur nomme les admins ; le créateur et les admins retirent un membre et modifient la fiche.
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, ImagePlus, Link2, LogOut, Pencil, Search, ShieldCheck, ShieldOff, Trash2, User, UserMinus, X } from "lucide-react";
import { shrinkImage } from "@/lib/shrink-image";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { Mirage } from "@/components/shared/mirage";
import { ChatAvatar } from "@/components/messages/chat-room";
import { CHAT_DESC_MAX, CHAT_NAME_MAX } from "@/lib/chats";
import { lastSeen, ONLINE_MS } from "@/lib/last-seen";

type Tab = "members" | "gifs" | "links";
type Chat = { id: string; kind: "group" | "channel"; name: string; description: string | null; avatar_url?: string | null; member_count: number; owner: string };
type Member = { wallet: string; role: string; name: string | null; username: string | null; avatar: string | null; lastSeen: string | null; me: boolean };
type GifItem = { id: string; url: string; at: string };
type LinkItem = { id: string; url: string; host: string; sender: string; name: string | null; at: string };

export function ChatInfo({ id }: { id: string }) {
  const { tr, lang } = useT();
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [chat, setChat] = useState<Chat | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("members");
  const [items, setItems] = useState<Record<Tab, unknown[] | null>>({ members: null, gifs: null, links: null });
  const [missing, setMissing] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Member | null>(null);
  const [editing, setEditing] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [uploading, setUploading] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  // Photo du groupe : réduite dans le navigateur, puis envoyée (recadrée en carré sur le serveur)
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (photoInput.current) photoInput.current.value = "";
    if (!raw) return;
    setUploading(true);
    const fd = new FormData();
    fd.append("file", await shrinkImage(raw));
    const r = await fetch(`/api/chats/${encodeURIComponent(id)}/photo`, { method: "POST", body: fd }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setUploading(false);
    if (!r?.ok) { toast.error(tr(j?.error ?? "Something went wrong")); return; }
    setChat((c) => c && { ...c, avatar_url: j.url });
    toast.success(tr("Photo updated"));
  }
  async function removePhoto() {
    setPhotoMenu(false);
    const r = await fetch(`/api/chats/${encodeURIComponent(id)}/photo`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast.error(tr("Something went wrong")); return; }
    setChat((c) => c && { ...c, avatar_url: null });
  }

  const load = useCallback((t: Tab) => {
    fetch(`/api/chats/${encodeURIComponent(id)}/info?tab=${t}`, { cache: "no-store" }).then(async (r) => {
      if (r.status === 404) { setMissing(true); return; }
      const j = await r.json();
      if (j.error) return;
      setChat(j.chat); setRole(j.role ?? null);
      setItems((o) => ({ ...o, [t]: j.items ?? [] }));
    }).catch(() => setItems((o) => ({ ...o, [t]: o[t] ?? [] })));
  }, [id]);
  useEffect(() => { if (isAuthenticated) load("members"); }, [isAuthenticated, load]);
  useEffect(() => { if (isAuthenticated && items[tab] === null) load(tab); }, [tab, isAuthenticated, items, load]);

  async function act(body: object) {
    const r = await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error(tr(j?.error ?? "Something went wrong")); return null; }
    return j;
  }
  function invite() {
    void navigator.clipboard?.writeText(`${location.origin}/messages/c/${id}`);
    toast.success(tr("Invite link copied"));
  }
  async function leave() {
    if (await act({ action: "leave" })) router.push("/messages");
  }
  async function member(action: "promote" | "demote" | "kick", m: Member) {
    setPicked(null);
    if (!(await act({ action, wallet: m.wallet }))) return;
    setItems((o) => ({
      ...o,
      members: action === "kick"
        ? (o.members as Member[]).filter((x) => x.wallet !== m.wallet)
        : (o.members as Member[]).map((x) => (x.wallet === m.wallet ? { ...x, role: action === "promote" ? "admin" : "member" } : x)),
    }));
    if (action === "kick") setChat((c) => c && { ...c, member_count: Math.max(0, c.member_count - 1) });
    toast.success(tr(action === "promote" ? "Now an admin" : action === "demote" ? "No longer an admin" : "Removed"));
  }

  const seen = (iso: string | null) => lastSeen(iso, tr, lang);

  if (!isAuthenticated) {
    return <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>;
  }
  if (missing) return <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("This group or channel does not exist.")}</p>;

  const isChannel = chat?.kind === "channel";
  const isAdmin = role === "owner" || role === "admin";
  const tabs: { k: Tab; label: string }[] = [
    { k: "members", label: tr(isChannel && !isAdmin ? "Admins" : isChannel ? "Subscribers" : "Members") },
    { k: "gifs", label: tr("GIFs") },
    { k: "links", label: tr("Links") },
  ];
  const members = (items.members as Member[] | null)?.filter((m) => {
    const s = q.trim().toLowerCase();
    return !s || [m.name, m.username, m.wallet].some((v) => v?.toLowerCase().includes(s));
  }) ?? null;
  const list = items[tab];

  return (
    <div className="mx-auto max-w-2xl pb-24">
      {/* Barre du haut */}
      <div className="sticky top-0 z-20 flex items-center gap-1 bg-background/95 px-2 pb-1 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur">
        <Link href={`/messages/c/${id}`} aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-[22px]" /></Link>
        <div className="flex-1" />
        {isAdmin && chat && <button onClick={() => setEditing(true)} className="h-9 rounded-full px-3 text-[15px] font-semibold text-[#34a4f1] hover:bg-muted">{tr("Edit")}</button>}
      </div>

      {!chat ? (
        <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>
      ) : (
        <>
          {/* Photo, nom, membres */}
          <div className="flex flex-col items-center px-4 pt-2 text-center">
            {/* Les admins touchent la photo pour la changer */}
            {isAdmin ? (
              <button onClick={() => (chat.avatar_url ? setPhotoMenu(true) : photoInput.current?.click())} aria-label={tr("Change photo")} className="relative rounded-full">
                <ChatAvatar name={chat.name} src={chat.avatar_url} size={96} />
                <span className="absolute bottom-0 right-0 flex size-8 items-center justify-center rounded-full border-[3px] border-background bg-[#34a4f1] text-white">
                  {uploading ? <Mirage className="size-3.5" /> : <Camera className="size-4" />}
                </span>
              </button>
            ) : <ChatAvatar name={chat.name} src={chat.avatar_url} size={96} />}
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={upload} />
            <h1 className="mt-3 text-[24px] font-bold leading-tight tracking-tight">{chat.name}</h1>
            <p className="mt-0.5 text-[14.5px] text-muted-foreground">{tr(isChannel ? "{n} subscribers" : "{n} members", { n: chat.member_count })}</p>
          </div>

          {/* Boutons d'action */}
          <div className="mt-5 grid grid-cols-2 gap-2 px-3">
            <button onClick={invite} className="flex flex-col items-center gap-1 rounded-2xl bg-card py-3 text-[13px] font-medium hover:bg-muted"><Link2 className="size-[22px] text-[#34a4f1]" />{tr("Invite link")}</button>
            {role && role !== "owner" ? (
              <button onClick={leave} className="flex flex-col items-center gap-1 rounded-2xl bg-card py-3 text-[13px] font-medium text-down hover:bg-muted"><LogOut className="size-[22px]" />{tr(isChannel ? "Unsubscribe" : "Leave")}</button>
            ) : role === "owner" ? (
              <button onClick={() => setEditing(true)} className="flex flex-col items-center gap-1 rounded-2xl bg-card py-3 text-[13px] font-medium hover:bg-muted"><Pencil className="size-[22px] text-[#34a4f1]" />{tr("Edit")}</button>
            ) : (
              <Link href={`/messages/c/${id}`} className="flex flex-col items-center gap-1 rounded-2xl bg-card py-3 text-[13px] font-medium hover:bg-muted"><User className="size-[22px] text-[#34a4f1]" />{tr(isChannel ? "Subscribe" : "Join the group")}</Link>
            )}
          </div>

          {/* Description et lien d'invitation */}
          <div className="mx-3 mt-3 divide-y divide-border/60 rounded-2xl bg-card">
            {chat.description && (
              <div className="px-4 py-3">
                <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">{chat.description}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{tr("Description")}</p>
              </div>
            )}
            <button onClick={invite} className="block w-full px-4 py-3 text-left">
              <p className="truncate text-[15px] text-[#34a4f1]">omdot.fun/messages/c/{id.slice(0, 8)}…</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{tr("Invite Link")}</p>
            </button>
          </div>

          {/* Onglets */}
          <div className="sticky top-[calc(max(8px,env(safe-area-inset-top))+44px)] z-10 mt-4 bg-background/95 backdrop-blur">
            <div className="flex gap-1 overflow-x-auto px-3 py-2 touch-pan-x overscroll-x-contain">
              {tabs.map((t) => (
                <button key={t.k} onClick={() => setTab(t.k)} className={`h-9 shrink-0 rounded-full px-4 text-[14.5px] font-semibold transition-colors ${tab === t.k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"}`}>{t.label}</button>
              ))}
            </div>
          </div>

          <div className="mx-3 mt-1 overflow-hidden rounded-2xl bg-card">
            {chat.kind === "group" && !role ? (
              <p className="px-4 py-10 text-center text-[14px] text-muted-foreground">{tr("Join the group to see its members and media.")}</p>
            ) : list === null ? (
              <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>
            ) : tab === "members" ? (
              <>
                {(items.members as Member[]).length > 8 && (
                  <label className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
                    <Search className="size-4 text-muted-foreground" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search members")} className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
                  </label>
                )}
                {members!.length === 0 ? (
                  <p className="px-4 py-10 text-center text-[14px] text-muted-foreground">{tr("No one found.")}</p>
                ) : members!.map((m) => {
                  const on = m.lastSeen && Date.now() - new Date(m.lastSeen).getTime() < ONLINE_MS;
                  return (
                    <button key={m.wallet} onClick={() => setPicked(m)} className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/50">
                      <span className="relative shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumb(avatarOr(m.avatar), 44)} alt="" className="size-11 rounded-full object-cover" />
                        {on && <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-card bg-[#2fbf71]" />}
                      </span>
                      <span className="min-w-0 flex-1 border-b border-border/40 py-1.5">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[15.5px] font-semibold">{m.name ?? (m.username ? `@${m.username}` : shortAddress(m.wallet))}</span>
                          {m.me && <span className="shrink-0 text-[13px] text-muted-foreground">{tr("(you)")}</span>}
                          {m.role !== "member" && <span className="ml-auto shrink-0 text-[13px] text-[#34a4f1]">{tr(m.role === "owner" ? "Owner" : "Admin")}</span>}
                        </span>
                        <span className={`block truncate text-[13.5px] ${on ? "text-[#34a4f1]" : "text-muted-foreground"}`}>{seen(m.lastSeen)}</span>
                      </span>
                    </button>
                  );
                })}
              </>
            ) : list.length === 0 ? (
              <p className="px-4 py-10 text-center text-[14px] text-muted-foreground">{tr(tab === "gifs" ? "No GIFs yet." : "No links yet.")}</p>
            ) : tab === "gifs" ? (
              <div className="grid grid-cols-3 gap-0.5 p-0.5">
                {(list as GifItem[]).map((g) => (
                  <span key={g.id} className="flex aspect-square items-center justify-center bg-muted/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.url} alt="GIF" loading="lazy" className="size-full object-contain" />
                  </span>
                ))}
              </div>
            ) : (
              (list as LinkItem[]).map((l) => (
                <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-[18px] font-bold uppercase text-muted-foreground">{l.host[0]}</span>
                  <span className="min-w-0 flex-1 border-b border-border/40 pb-2">
                    <span className="block truncate text-[15px] font-semibold">{l.host}</span>
                    <span className="block truncate text-[13.5px] text-[#34a4f1]">{l.url}</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{l.name ?? shortAddress(l.sender)} · {new Date(l.at).toLocaleDateString(lang || undefined, { month: "short", day: "numeric" })}</span>
                  </span>
                </a>
              ))
            )}
          </div>
        </>
      )}

      {/* Toucher un membre : profil, admin, retirer */}
      {picked && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setPicked(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-t-[22px] bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:rounded-[22px]">
            <p className="truncate px-3 pb-2 pt-1 text-[15px] font-semibold">{picked.name ?? shortAddress(picked.wallet)}</p>
            <Link href={`/profile/${picked.wallet}`} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[15px] hover:bg-muted"><User className="size-5" />{tr("View profile")}</Link>
            {role === "owner" && !picked.me && picked.role === "member" && (
              <button onClick={() => member("promote", picked)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><ShieldCheck className="size-5" />{tr("Make admin")}</button>
            )}
            {role === "owner" && picked.role === "admin" && (
              <button onClick={() => member("demote", picked)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><ShieldOff className="size-5" />{tr("Remove admin")}</button>
            )}
            {!picked.me && picked.role !== "owner" && (role === "owner" || (role === "admin" && picked.role === "member")) && (
              <button onClick={() => member("kick", picked)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-down hover:bg-muted"><UserMinus className="size-5" />{tr(isChannel ? "Remove subscriber" : "Remove from group")}</button>
            )}
          </div>
        </div>
      )}

      {photoMenu && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setPhotoMenu(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-t-[22px] bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:rounded-[22px]">
            <button onClick={() => { setPhotoMenu(false); photoInput.current?.click(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><ImagePlus className="size-5" />{tr("Change photo")}</button>
            <button onClick={removePhoto} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-down hover:bg-muted"><Trash2 className="size-5" />{tr("Remove photo")}</button>
          </div>
        </div>
      )}

      {editing && chat && (
        <EditSheet
          chat={chat}
          onClose={() => setEditing(false)}
          onSave={async (name, description) => {
            if (!(await act({ action: "edit", name, description }))) return;
            setChat((c) => c && { ...c, name, description: description || null });
            setEditing(false);
            toast.success(tr("Saved"));
          }}
        />
      )}
    </div>
  );
}

function EditSheet({ chat, onClose, onSave }: { chat: Chat; onClose: () => void; onSave: (name: string, description: string) => Promise<void> }) {
  const { tr } = useT();
  const [name, setName] = useState(chat.name);
  const [desc, setDesc] = useState(chat.description ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-[22px] bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[22px]">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[18px] font-bold">{tr("Edit")}</p>
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
        </div>
        <label className="block text-[13px] text-muted-foreground">{tr("Name")}</label>
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, CHAT_NAME_MAX))} className="mt-1 h-11 w-full rounded-xl bg-muted px-3 text-[16px] outline-none" />
        <label className="mt-3 block text-[13px] text-muted-foreground">{tr("Description")}</label>
        <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, CHAT_DESC_MAX))} rows={3} className="mt-1 w-full resize-none rounded-xl bg-muted px-3 py-2.5 text-[16px] outline-none" />
        <button
          disabled={busy || name.trim().length < 2}
          onClick={async () => { setBusy(true); await onSave(name.trim(), desc.trim()); setBusy(false); }}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-[16px] font-bold text-background disabled:opacity-40"
        >
          {busy && <Mirage className="size-4" />}{tr("Save")}
        </button>
      </div>
    </div>
  );
}
