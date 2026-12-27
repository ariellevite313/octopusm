"use client";

/** Mes conversations privées, et le réglage « J'accepte les messages ». */
import { thumb } from "@/lib/thumb";
import { StatusRow } from "@/components/social/status-row";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { Mirage } from "@/components/shared/mirage";
import { ArrowLeft, Camera, MailPlus, Plus, Search, Settings, X } from "lucide-react";
import { shrinkImage } from "@/lib/shrink-image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChatAvatar } from "./chat-room";

type ChatItem = { id: string; kind: "group" | "channel"; name: string; avatar_url?: string | null; member_count: number; last_message_at: string; last_text: string | null; last_sender_name?: string | null; unread: number };
type Tab = "chats" | "group" | "channel";

type Item = { wallet: string; name: string | null; avatar: string | null; lastText: string | null; lastAt: string; mine: boolean; unread: number };

/** Heure du jour, ou date courte (comme la liste de Telegram) */
function clock(iso: string) {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (now.getTime() - d.getTime() < 6 * 86_400_000) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function ago(iso: string, tr: (s: string, v?: Record<string, string | number>) => string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return tr("just now");
  if (s < 3600) return tr("{n}m ago", { n: Math.floor(s / 60) });
  if (s < 86400) return tr("{n}h ago", { n: Math.floor(s / 3600) });
  return tr("{n}d ago", { n: Math.floor(s / 86400) });
}

export function MessagesList() {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  // Onglets comme Telegram : discussions privées, groupes, chaînes
  const [tab, setTab] = useState<Tab>("chats");
  const [chats, setChats] = useState<ChatItem[] | null>(null);
  const [verified, setVerified] = useState(false);
  const [creating, setCreating] = useState<"group" | "channel" | null>(null);
  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    const load = () => fetch("/api/chats", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!off) { setChats(j.items ?? []); setVerified(!!j.verified); } }).catch(() => { if (!off) setChats([]); });
    load();
    const t = setInterval(load, 15_000);
    return () => { off = true; clearInterval(t); };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) { setItems([]); return; }
    let off = false;
    const load = () => fetch("/api/messages", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!off) setItems(j.items ?? []); }).catch(() => { if (!off) setItems([]); });
    load();
    fetch("/api/messages/settings", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!off) setOpen(j.open !== false); }).catch(() => {});
    const t = setInterval(load, 15_000);
    return () => { off = true; clearInterval(t); };
  }, [isAuthenticated]);

  async function toggle() {
    if (open === null) return;
    const next = !open;
    setOpen(next);
    const r = await fetch("/api/messages/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open: next }) }).catch(() => null);
    if (!r?.ok) setOpen(!next);
  }

  // Toujours vers l'accueil : revenir « à la page d'avant » rouvrait la discussion qu'on venait de quitter, sans fin
  const router = useRouter();
  const back = () => router.push("/");
  const [q, setQ] = useState("");
  const [settings, setSettings] = useState(false);
  const shown = (items ?? []).filter((c) => !q.trim() || (c.name ?? c.wallet).toLowerCase().includes(q.trim().toLowerCase()));
  const write = () => window.dispatchEvent(new CustomEvent("open-search"));
  const create = (k: "group" | "channel") => {
    if (!verified) { toast.error(tr("Only verified accounts (1000 Omero or more) can create groups and channels")); return; }
    setCreating(k);
  };
  const shownChats = (chats ?? []).filter((c) => c.kind === tab && (!q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase())));

  // Barre du haut propre à la page (comme les messages de X) : retour, titre, réglages
  const top = (
    <div className="sticky top-0 z-20 flex items-center gap-2 bg-background/95 px-2 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] backdrop-blur lg:pt-3">
      <button onClick={back} aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted lg:hidden"><ArrowLeft className="size-5" /></button>
      <h1 className="flex-1 px-2 text-[20px] font-bold tracking-tight">{tr("Messages")}</h1>
      {isAuthenticated && <button onClick={() => setSettings(true)} aria-label={tr("Settings")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><Settings className="size-5" /></button>}
    </div>
  );

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-xl pb-28">
        {top}
        <div className="px-6 pt-16 text-center">
          <p className="text-[26px] font-extrabold leading-tight tracking-tight">{tr("Welcome to your inbox!")}</p>
          <p className="mt-2 text-[15px] text-muted-foreground">{tr("Connect your wallet to see your messages.")}</p>
          <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="mt-6 h-12 rounded-full bg-foreground px-7 text-[15px] font-bold text-background">{tr("Connect Wallet")}</button>
        </div>
      </div>
    );
  }

  const tabs = (
    <div className="flex border-b border-border px-2">
      {(["chats", "group", "channel"] as Tab[]).map((k) => {
        const n = k === "chats" ? (items ?? []).filter((c) => c.unread).length : (chats ?? []).filter((c) => c.kind === k && c.unread > 0).length;
        return (
          <button key={k} onClick={() => setTab(k)} className={`relative flex flex-1 items-center justify-center gap-1.5 py-3 text-[15px] font-bold ${tab === k ? "text-foreground" : "text-muted-foreground"}`}>
            {tr(k === "chats" ? "Chats" : k === "group" ? "Groups" : "Updates")}
            {n > 0 && <span className="rounded-full bg-[#34a4f1] px-1.5 text-[11px] font-bold text-white">{n}</span>}
            {tab === k && <span aria-hidden className="absolute inset-x-6 bottom-0 h-[3px] rounded-full bg-foreground" />}
          </button>
        );
      })}
    </div>
  );

  if (tab !== "chats") {
    const k = tab;
    return (
      <div className="mx-auto max-w-xl pb-28">
        {top}
        {tabs}
        {/* Actus comme WhatsApp : les statuts en haut, puis les chaînes */}
        {k === "channel" && <StatusRow />}
        {k === "channel" && <p className="px-4 pb-1 pt-4 text-[17px] font-extrabold">{tr("Channels")}</p>}
        {chats === null ? (
          <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
        ) : shownChats.length === 0 ? (
          <div className={`px-6 text-center ${k === "channel" ? "pt-6" : "pt-14"}`}>
            <p className="text-[22px] font-extrabold tracking-tight">{tr(k === "group" ? "Groups" : "Channels")}</p>
            <p className="mx-auto mt-2 max-w-sm text-[15px] leading-snug text-muted-foreground">
              {tr(k === "group" ? "Talk with up to 200 people. Join a group with its invite link." : "Broadcast to your followers: only admins post, everyone else reads. Join a channel with its link.")}
            </p>
            <button onClick={() => create(k)} className="mt-6 h-12 rounded-full bg-foreground px-7 text-[15px] font-bold text-background">{tr(k === "group" ? "New group" : "New channel")}</button>
          </div>
        ) : (
          <div>
            {/* Lignes comme Telegram : nom et heure, puis « Nom : message » et le nombre de non-lus */}
            {shownChats.map((c) => (
              <Link key={c.id} href={`/messages/c/${c.id}`} className="flex items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/40">
                <ChatAvatar name={c.name} src={c.avatar_url} size={54} />
                <div className="min-w-0 flex-1 border-b border-border/60 py-2">
                  <div className="flex items-baseline gap-2">
                    <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[16px] font-semibold">
                      <span className="truncate">{c.name}</span>
                    </p>
                    <span className="shrink-0 text-[12.5px] text-muted-foreground">{clock(c.last_message_at)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-[14.5px] text-muted-foreground">
                      {c.last_text && c.last_sender_name && k === "group" && <span className="text-foreground">{c.last_sender_name === "me" ? tr("You") : c.last_sender_name}: </span>}
                      {c.last_text ?? tr(k === "group" ? "{n} members" : "{n} subscribers", { n: c.member_count })}
                    </p>
                    {c.unread > 0 && <span className="min-w-[22px] shrink-0 rounded-full bg-[#34a4f1] px-1.5 text-center text-[12px] font-bold leading-[22px] text-white">{c.unread > 999 ? "999+" : c.unread}</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
        <button onClick={() => create(k)} aria-label={tr(k === "group" ? "New group" : "New channel")} className="fixed bottom-[calc(env(safe-area-inset-bottom)+104px)] right-4 z-30 flex size-14 items-center justify-center rounded-full bg-foreground text-background shadow-lg lg:bottom-8">
          <Plus className="size-6" />
        </button>
        {creating && <CreateChat kind={creating} onClose={() => setCreating(null)} />}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl pb-28">
      {top}
      {tabs}
      {(items?.length ?? 0) > 0 && (
        <div className="px-4 pb-2">
          <label className="flex h-10 items-center gap-2 rounded-full bg-muted px-4 text-muted-foreground">
            <Search className="size-4 shrink-0" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search messages")} className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground" />
          </label>
        </div>
      )}
      {items === null ? (
        <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
      ) : items.length === 0 ? (
        <div className="px-6 pt-16 text-center">
          <p className="text-[26px] font-extrabold leading-tight tracking-tight">{tr("Welcome to your inbox!")}</p>
          <p className="mx-auto mt-2 max-w-sm text-[15px] leading-snug text-muted-foreground">{tr("Private conversations with the people you follow and who follow you back.")}</p>
          <button onClick={write} className="mt-6 h-12 rounded-full bg-foreground px-7 text-[15px] font-bold text-background">{tr("Write a message")}</button>
        </div>
      ) : (
        <div>
          {shown.map((c) => (
            <Link key={c.wallet} href={`/messages/${encodeURIComponent(c.wallet)}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(avatarOr(c.avatar), 48)} alt="" className="size-12 shrink-0 rounded-full object-cover" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <p className={`truncate text-[15px] ${c.unread ? "font-extrabold" : "font-bold"}`}>{c.name ?? shortAddress(c.wallet)}</p>
                  <span className="shrink-0 text-[13px] text-muted-foreground">· {ago(c.lastAt, tr)}</span>
                </div>
                <p className={`truncate text-[14.5px] ${c.unread ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{c.mine ? `${tr("You")}: ` : ""}{c.lastText}</p>
              </div>
              {c.unread > 0 && <span className="size-2.5 shrink-0 rounded-full bg-[#34a4f1]" aria-label={String(c.unread)} />}
            </Link>
          ))}
          {shown.length === 0 && <p className="py-10 text-center text-[14px] text-muted-foreground">{tr("No results")}</p>}
        </div>
      )}

      {/* Nouveau message (comme sur X) */}
      <button onClick={write} aria-label={tr("Write a message")} className="fixed bottom-[calc(env(safe-area-inset-bottom)+104px)] right-4 z-30 flex size-14 items-center justify-center rounded-full bg-foreground text-background shadow-lg lg:bottom-8">
        <MailPlus className="size-6" />
      </button>

      {settings && (
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setSettings(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-[26px] bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+18px)] pt-3 sm:rounded-[26px]">
            <div className="flex items-center justify-between">
              <p className="text-[17px] font-bold">{tr("Message settings")}</p>
              <button onClick={() => setSettings(false)} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
            </div>
            <button onClick={toggle} role="switch" aria-checked={!!open} disabled={open === null} className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-muted/60 p-4 text-left">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold">{tr("Accept messages")}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{tr("Only people who follow each other can write to each other.")}</span>
              </span>
              <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${open ? "bg-foreground" : "bg-muted-foreground/40"}`}>
                <span className={`absolute top-0.5 size-6 rounded-full bg-background shadow transition-all ${open ? "left-[22px]" : "left-0.5"}`} />
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Création d'un groupe ou d'une chaîne : nom et description, puis ouverture du chat */
function CreateChat({ kind, onClose }: { kind: "group" | "channel"; onClose: () => void }) {
  const { tr } = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!photo) { setPreview(null); return; } const u = URL.createObjectURL(photo); setPreview(u); return () => URL.revokeObjectURL(u); }, [photo]);
  async function submit() {
    if (name.trim().length < 2 || busy) return;
    setBusy(true);
    const r = await fetch("/api/chats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, name, description: desc }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { setBusy(false); toast.error(tr(j?.error ?? "Something went wrong")); return; }
    // Photo choisie : envoyée juste après la création
    if (photo) {
      const fd = new FormData();
      fd.append("file", await shrinkImage(photo));
      const up = await fetch(`/api/chats/${encodeURIComponent(j.id)}/photo`, { method: "POST", body: fd }).catch(() => null);
      if (!up?.ok) toast.error(tr((await up?.json().catch(() => ({})))?.error ?? "Could not upload right now"));
    }
    router.push(`/messages/c/${j.id}`);
  }
  const inp = "w-full rounded-xl bg-muted px-3 text-[16px] text-foreground outline-none";
  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-[26px] bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+18px)] pt-3 sm:rounded-[26px]">
        <div className="flex items-center justify-between">
          <p className="text-[17px] font-bold">{tr(kind === "group" ? "New group" : "New channel")}</p>
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
        </div>
        <div className="mt-3 space-y-3">
          {/* Photo et nom côte à côte, comme Telegram */}
          <div className="flex items-center gap-3">
            <button onClick={() => pick.current?.click()} aria-label={tr("Add a photo")} className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#34a4f1] text-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <Camera className="size-6" />}
            </button>
            <input ref={pick} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 48))} placeholder={tr("Name")} className={`${inp} h-11`} />
          </div>
          <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 240))} rows={3} placeholder={tr("Description (optional)")} className={`${inp} resize-none py-2.5`} />
          <p className="text-[12.5px] text-muted-foreground">{tr(kind === "group" ? "Everyone in the group can write. Share the invite link to bring people in." : "Only you and your admins post. Share the link so people can subscribe.")}</p>
          <button onClick={submit} disabled={name.trim().length < 2 || busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
            {busy && <Mirage className="size-4" />}{tr("Create")}
          </button>
        </div>
      </div>
    </div>
  );
}
