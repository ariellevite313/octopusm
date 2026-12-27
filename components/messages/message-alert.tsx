"use client";

/**
 * Nouveaux messages : quand on arrive sur OM (ou qu'on revient sur l'onglet) avec des messages non lus,
 * une carte descend en haut de l'écran, comme une notification : photo, nom et début du message.
 * Un toucher ouvre la conversation. Rien sur les pages de la messagerie.
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { splashLeft } from "@/lib/splash";

type Conv = { wallet: string; name: string | null; avatar: string | null; lastText: string | null; mine: boolean; unread: number };
type Alert = { total: number; convs: Conv[] };
const seenKey = (w: string) => `om-dm-alert:${w}`;

export function MessageAlert() {
  const { walletAddress } = useAuth();
  const { tr } = useT();
  const router = useRouter();
  const path = usePathname();
  const [a, setA] = useState<Alert | null>(null);
  const busy = useRef(false);
  const inMessages = path?.startsWith("/messages");

  const check = useCallback(async (w: string) => {
    if (busy.current || document.visibilityState !== "visible") return;
    busy.current = true;
    try {
      const r = await fetch("/api/messages/unread", { cache: "no-store" });
      const { count } = (await r.json()) as { count: number };
      // Ne montre que s'il y a plus de non-lus que la dernière fois qu'on a prévenu (pas à chaque retour)
      let seen = 0;
      try { seen = Number(sessionStorage.getItem(seenKey(w)) ?? 0); } catch { /* sans effet */ }
      try { sessionStorage.setItem(seenKey(w), String(count)); } catch { /* sans effet */ }
      if (!count || count <= seen) return;
      const j = (await (await fetch("/api/messages", { cache: "no-store" })).json()) as { items?: Conv[] };
      const convs = (j.items ?? []).filter((c) => c.unread > 0 && !c.mine);
      if (convs.length) setA({ total: count, convs });
      else {
        // Seulement des groupes non lus : une carte vers la messagerie
        const g = (await (await fetch("/api/chats", { cache: "no-store" })).json()) as { items?: { id: string; kind: string; name: string; avatar_url?: string | null; unread: number; last_text: string | null }[] };
        const gs = (g.items ?? []).filter((c) => c.kind === "group" && c.unread > 0);
        if (gs.length) setA({ total: count, convs: gs.map((c) => ({ wallet: `chat:${c.id}`, name: c.name, avatar: c.avatar_url ?? null, lastText: c.last_text, mine: false, unread: c.unread })) });
      }
    } catch { /* sans effet */ } finally { busy.current = false; }
  }, []);

  useEffect(() => {
    if (!walletAddress || inMessages) return;
    const t = setTimeout(() => check(walletAddress), 2600 + splashLeft());
    const onVis = () => { if (document.visibilityState === "visible") check(walletAddress); };
    document.addEventListener("visibilitychange", onVis);
    const id = setInterval(onVis, 90_000);
    return () => { clearTimeout(t); clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [walletAddress, inMessages, check]);

  useEffect(() => { if (inMessages) setA(null); }, [inMessages]);
  useEffect(() => { if (!a) return; const t = setTimeout(() => setA(null), 7000); return () => clearTimeout(t); }, [a]);
  if (!a || inMessages) return null;

  const first = a.convs[0];
  const who = (c: Conv) => c.name ?? `${c.wallet.slice(0, 4)}…${c.wallet.slice(-4)}`;
  const one = a.convs.length === 1;
  const open = () => { setA(null); router.push(one ? (first.wallet.startsWith("chat:") ? `/messages/c/${first.wallet.slice(5)}` : `/messages/${first.wallet}`) : "/messages"); };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[190] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+10px)]">
      <div role="alert" onClick={open} className="dm-alert pointer-events-auto flex w-full max-w-md cursor-pointer items-center gap-3 rounded-[22px] border border-border bg-card/95 p-3 pr-2 shadow-2xl backdrop-blur">
        <span className="relative flex shrink-0">
          {a.convs.slice(0, 3).map((c, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={c.wallet} src={thumb(c.avatar || "/omdot-icon.png", 64)} alt="" className={`size-11 rounded-full border-2 border-card bg-muted object-cover ${i ? "-ml-5" : ""}`} style={{ zIndex: 3 - i }} />
          ))}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-foreground">
            {one ? who(first) : tr("{n} new messages", { n: a.total })}
          </span>
          <span className="block truncate text-[13px] text-muted-foreground">
            {one ? (first.lastText?.trim() || tr("New message")) : tr("From {names}", { names: a.convs.slice(0, 3).map(who).join(", ") + (a.convs.length > 3 ? ` +${a.convs.length - 3}` : "") })}
          </span>
        </span>
        {a.total > 1 && <span className="num shrink-0 rounded-full bg-foreground px-2 py-0.5 text-[12px] font-bold text-background">{a.total}</span>}
        <button onClick={(e) => { e.stopPropagation(); setA(null); }} aria-label={tr("Close")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
      </div>
    </div>
  );
}
