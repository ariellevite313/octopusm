"use client";

/** Mes conversations privées, et le réglage « J'accepte les messages ». */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { Mirage } from "@/components/shared/mirage";
import { ArrowLeft, MailPlus, Search, Settings, X } from "lucide-react";
import { useSafeBack } from "@/hooks/use-safe-back";

type Item = { wallet: string; name: string | null; avatar: string | null; lastText: string | null; lastAt: string; mine: boolean; unread: number };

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

  const back = useSafeBack("/");
  const [q, setQ] = useState("");
  const [settings, setSettings] = useState(false);
  const shown = (items ?? []).filter((c) => !q.trim() || (c.name ?? c.wallet).toLowerCase().includes(q.trim().toLowerCase()));
  const write = () => window.dispatchEvent(new CustomEvent("open-search"));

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

  return (
    <div className="mx-auto max-w-xl pb-28">
      {top}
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
              <img src={avatarOr(c.avatar)} alt="" className="size-12 shrink-0 rounded-full object-cover" />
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
