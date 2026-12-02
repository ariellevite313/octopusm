"use client";

/** Nombre de messages privés non lus (rafraîchi toutes les 30 s et quand une conversation est lue). */
import { useEffect, useState } from "react";
import { useAuth } from "@/providers/auth-provider";

export function useUnreadMessages(): number {
  const { isAuthenticated } = useAuth();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!isAuthenticated) { setN(0); return; }
    let off = false;
    const load = () => fetch("/api/messages/unread", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!off) setN(Number(j.count) || 0); }).catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    window.addEventListener("messages-read", load);
    return () => { off = true; clearInterval(t); window.removeEventListener("messages-read", load); };
  }, [isAuthenticated]);
  return n;
}
