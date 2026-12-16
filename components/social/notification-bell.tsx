"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Mail } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { useUnreadMessages } from "@/components/messages/use-unread-messages";
import { PopBadge, swingBell, usePopOnIncrease } from "@/components/motion/moments";

/** Nombre de notifications non lues (vérifié toutes les minutes, remis à 0 quand on les lit). */
export function useUnreadNotifications(): number {
  const { isAuthenticated } = useAuth();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!isAuthenticated) { setUnread(0); return; }
    let off = false;
    const load = () => fetch("/api/notifications?count=1", { cache: "no-store" }).then((r) => r.json()).then((j) => !off && setUnread(j.unread ?? 0)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    const onRead = () => setUnread(0);
    window.addEventListener("notifications-read", onRead);
    return () => { off = true; clearInterval(t); window.removeEventListener("notifications-read", onRead); };
  }, [isAuthenticated]);
  return unread;
}

/** Cloche des notifications : un point quand il y en a de non lues. */
export function NotificationBell({ className = "", iconClass = "size-[22px]", children }: { className?: string; iconClass?: string; children?: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const { tr } = useT();
  const unread = useUnreadNotifications();
  // Nouvelle notification : la cloche se balance et le point saute
  const bell = useRef<HTMLSpanElement>(null);
  const dot = usePopOnIncrease<HTMLSpanElement>(unread, () => swingBell(bell.current));
  if (!isAuthenticated) return null;
  return (
    <Link href="/notifications" aria-label={tr("Notifications")} title={tr("Notifications")} className={`relative flex items-center justify-center ${className}`}>
      <span ref={bell} className="relative flex shrink-0">
        <Bell className={iconClass} strokeWidth={1.75} />
        <span ref={dot} className={`absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-down ring-2 ring-background ${unread > 0 ? "" : "hidden"}`} />
      </span>
      {children}
    </Link>
  );
}

/** Bouton « Messages » de la colonne sur ordinateur : un point quand des messages privés ne sont pas lus. */
export function MessagesRailLink({ className = "", active = false, children }: { className?: string; active?: boolean; children?: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const { tr } = useT();
  const unread = useUnreadMessages();
  if (!isAuthenticated) return null;
  return (
    <Link href="/messages" aria-label={tr("Messages")} title={tr("Messages")} aria-current={active ? "page" : undefined} className={`relative flex items-center justify-center ${active ? "font-semibold text-foreground" : ""} ${className}`}>
      <span className="relative flex shrink-0">
        <Mail className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} />
        {unread > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-down px-1 text-center text-[11px] font-bold leading-[18px] text-white ring-2 ring-background">{unread > 99 ? "99+" : unread}</span>}
      </span>
      {children}
    </Link>
  );
}

/** Ligne « Notifications » du menu téléphone, avec le nombre de non lues. */
export function NotificationMenuLink({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { isAuthenticated } = useAuth();
  const { tr } = useT();
  const unread = useUnreadNotifications();
  if (!isAuthenticated) return null;
  return (
    <Link
      href="/notifications"
      onClick={onClick}
      className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition-colors hover:bg-muted hover:text-foreground ${active ? "bg-muted text-foreground" : "text-muted-foreground"}`}
    >
      {tr("Notifications")}
      {unread > 0 && <PopBadge count={unread} className="min-w-6 rounded-full bg-down px-2 py-0.5 text-center text-xs font-bold text-white" />}
    </Link>
  );
}

/** Lien « Messages » du menu, avec le nombre de messages privés non lus */
export function MessagesMenuLink({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { isAuthenticated } = useAuth();
  const { tr } = useT();
  const unread = useUnreadMessages();
  if (!isAuthenticated) return null;
  return (
    <Link
      href="/messages"
      onClick={onClick}
      className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition-colors hover:bg-muted hover:text-foreground ${active ? "bg-muted text-foreground" : "text-muted-foreground"}`}
    >
      {tr("Messages")}
      {unread > 0 && <PopBadge count={unread} className="min-w-6 rounded-full bg-down px-2 py-0.5 text-center text-xs font-bold text-white" />}
    </Link>
  );
}
