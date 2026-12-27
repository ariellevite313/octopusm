"use client";

/** Fenêtre « Abonnés / Abonnements / Mutuels » d'un profil, avec Suivre et pourboire $WARREN sur chaque ligne. */
import { thumb } from "@/lib/thumb";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { OmeroTipButton } from "@/components/social/tip-hub";

export type FollowKind = "followers" | "following" | "mutual";
type U = { wallet: string; name: string; username: string | null; avatar: string; i_follow: boolean; me: boolean };

export function FollowListSheet({ wallet, initial, onClose }: { wallet: string; initial: FollowKind; onClose: () => void }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [kind, setKind] = useState<FollowKind>(initial);
  const [users, setUsers] = useState<U[] | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let off = false;
    setUsers(null);
    fetch(`/api/follow/list?wallet=${encodeURIComponent(wallet)}&kind=${kind}`, { cache: "no-store" })
      .then((r) => r.json()).then((j) => !off && setUsers(j.users ?? [])).catch(() => !off && setUsers([]));
    return () => { off = true; };
  }, [wallet, kind]);

  async function toggle(u: U) {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setUsers((l) => l?.map((x) => (x.wallet === u.wallet ? { ...x, i_follow: !x.i_follow } : x)) ?? l);
    const r = await fetch("/api/follow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet: u.wallet }) });
    if (!r.ok) { toast.error(tr("Something went wrong")); setUsers((l) => l?.map((x) => (x.wallet === u.wallet ? { ...x, i_follow: u.i_follow } : x)) ?? l); }
  }

  const TABS: [FollowKind, string][] = [["followers", tr("Followers")], ["following", tr("Following")], ["mutual", tr("Mutual")]];
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className="flex h-[82vh] w-full max-w-lg flex-col rounded-t-[28px] border-t border-border bg-card text-foreground shadow-2xl md:h-[70vh] md:rounded-[28px] md:border">
        <button onClick={onClose} aria-label={tr("Close")} className="mx-auto flex h-8 w-full shrink-0 items-center justify-center">
          <span className="h-1.5 w-11 rounded-full bg-muted-foreground/30" />
        </button>
        <div className="flex shrink-0 border-b border-border">
          {TABS.map(([k, label]) => (
            <button key={k} onClick={() => setKind(k)} className={`relative flex-1 py-3 text-[15px] font-semibold ${kind === k ? "text-foreground" : "text-muted-foreground"}`}>
              {label}
              {kind === k && <span className="absolute inset-x-6 bottom-0 h-[2px] rounded-full bg-foreground" />}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {users === null ? (
            <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>
          ) : users.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">{tr("Nobody here yet.")}</p>
          ) : (
            <ul>
              {users.map((u) => (
                <li key={u.wallet} className="flex items-center gap-3 px-4 py-3">
                  <Link href={`/profile/${u.wallet}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumb(u.avatar, 44)} alt="" className="size-11 shrink-0 rounded-full bg-muted object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold">{u.name}</span>
                      <span className="block truncate text-[13px] text-muted-foreground">{u.username ? `@${u.username}` : `${u.wallet.slice(0, 4)}…${u.wallet.slice(-4)}`}</span>
                    </span>
                  </Link>
                  {!u.me && (
                    <>
                      <OmeroTipButton to={u.wallet} name={u.name} className="size-9 justify-center rounded-full border border-border" />
                      <button onClick={() => toggle(u)} className={`h-9 w-[96px] shrink-0 rounded-full text-[13px] font-bold ${u.i_follow ? "border border-border text-foreground" : "bg-foreground text-background"}`}>
                        {u.i_follow ? tr("btn:Following") : tr("Follow")}
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
