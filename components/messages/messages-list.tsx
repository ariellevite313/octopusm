"use client";

/** Mes conversations privées, et le réglage « J'accepte les messages ». */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { Mirage } from "@/components/shared/mirage";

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

  if (!isAuthenticated) {
    return (
      <div className="space-y-4 px-1">
        <h1 className="text-[28px] font-bold tracking-tight">{tr("Messages")}</h1>
        <div className="rounded-[28px] border border-border bg-card p-6 text-center">
          <p className="text-[15px] text-muted-foreground">{tr("Connect your wallet to see your messages.")}</p>
          <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary mt-4 h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-[28px] font-bold tracking-tight">{tr("Messages")}</h1>
        {open !== null && (
          <button onClick={toggle} role="switch" aria-checked={open} className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground">
            {tr("Accept messages")}
            <span className={`relative h-6 w-11 rounded-full transition-colors ${open ? "bg-foreground" : "bg-muted"}`}>
              <span className={`absolute top-0.5 size-5 rounded-full bg-background shadow transition-all ${open ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </button>
        )}
      </div>
      <p className="px-1 text-[13px] text-muted-foreground">{tr("Only people who follow each other can write to each other.")}</p>
      {items === null ? (
        <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
      ) : items.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{tr("No messages yet. Open a profile you follow and tap Message.")}</p>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-[24px] border border-border bg-card">
          {items.map((c) => (
            <Link key={c.wallet} href={`/messages/${encodeURIComponent(c.wallet)}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={avatarOr(c.avatar)} alt="" className="size-12 shrink-0 rounded-full object-cover" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate text-[15px] ${c.unread ? "font-extrabold" : "font-bold"}`}>{c.name ?? shortAddress(c.wallet)}</p>
                  <span className="shrink-0 text-[12px] text-muted-foreground">{ago(c.lastAt, tr)}</span>
                </div>
                <p className={`truncate text-[14px] ${c.unread ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{c.mine ? `${tr("You")}: ` : ""}{c.lastText}</p>
              </div>
              {c.unread > 0 && <span className="min-w-6 rounded-full bg-down px-2 py-0.5 text-center text-xs font-bold text-white">{c.unread > 99 ? "99+" : c.unread}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
