"use client";

/** Une conversation privée (texte), rafraîchie toutes les 5 s. Messages gardés par OM, pas sur la blockchain. */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { Mirage } from "@/components/shared/mirage";

type Msg = { id: string; mine: boolean; text: string; at: string; read: boolean };
type Peer = { wallet: string; name: string | null; avatar: string | null };
const MAX = 1000;

export function Conversation({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [peer, setPeer] = useState<Peer | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [block, setBlock] = useState<"not_mutual" | "closed" | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    const load = () => fetch(`/api/messages/${encodeURIComponent(wallet)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (off || j.error) return;
      setPeer(j.peer); setBlock(j.block ?? null); setMsgs(j.messages ?? []);
      window.dispatchEvent(new CustomEvent("messages-read"));
    }).catch(() => { if (!off) setMsgs((m) => m ?? []); });
    load();
    const t = setInterval(load, 5_000);
    return () => { off = true; clearInterval(t); };
  }, [wallet, isAuthenticated]);

  // Descend en bas quand un message arrive
  useEffect(() => {
    if (msgs && msgs.length !== count.current) { count.current = msgs.length; end.current?.scrollIntoView({ block: "end" }); }
  }, [msgs]);

  async function send() {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    const r = await fetch(`/api/messages/${encodeURIComponent(wallet)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setSending(false);
    if (!r?.ok) { toast.error(tr(j?.error ?? "Could not send right now")); return; }
    setText("");
    setMsgs((m) => [...(m ?? []), j.message]);
  }

  if (!isAuthenticated) {
    return <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>;
  }

  const name = peer?.name ?? shortAddress(wallet);
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-10rem)] flex-col">
      {/* Fond à motifs : Omero et petits dessins d'OM, en traits discrets (suit le thème clair / sombre) */}
      <div aria-hidden className="chat-doodles pointer-events-none absolute inset-y-0 -inset-x-4 -z-10" />
      <div className="sticky top-0 z-10 -mx-4 flex items-center gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
        <Link href="/messages" aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></Link>
        <Link href={`/profile/${encodeURIComponent(wallet)}`} className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatarOr(peer?.avatar ?? null)} alt="" className="size-10 shrink-0 rounded-full object-cover" />
          <span className="truncate text-[16px] font-bold">{name}</span>
        </Link>
      </div>

      <div className="flex-1 space-y-2 py-4">
        {msgs === null ? (
          <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
        ) : msgs.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">{tr("Say hello to {name}.", { name })}</p>
        ) : msgs.map((m, i) => {
          const last = i === msgs.length - 1;
          return (
            <div key={m.id} className={`flex flex-col ${m.mine ? "items-end" : "items-start"}`}>
              <p className={`max-w-[80%] whitespace-pre-wrap break-words rounded-[22px] px-4 py-2.5 text-[15px] ${m.mine ? "rounded-br-md bg-foreground text-background" : "rounded-bl-md bg-muted text-foreground"}`}>{m.text}</p>
              {last && m.mine && <span className="mt-1 text-[11px] text-muted-foreground">{m.read ? tr("Seen") : tr("Sent")}</span>}
            </div>
          );
        })}
        <div ref={end} />
      </div>

      {block ? (
        <p className="sticky bottom-24 rounded-2xl bg-muted px-4 py-3 text-center text-[13px] text-muted-foreground md:bottom-4">
          {block === "closed" ? tr("This person does not accept messages") : tr("You can only message people who follow you back")}
        </p>
      ) : (
        <div className="sticky bottom-24 flex items-end gap-2 rounded-[26px] border border-border bg-card p-1.5 md:bottom-4">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX))}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            rows={1}
            placeholder={tr("Write a message")}
            className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none"
          />
          <button onClick={send} disabled={!text.trim() || sending} aria-label={tr("Send")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40">
            {sending ? <Mirage className="size-4" /> : <ArrowUp className="size-5" />}
          </button>
        </div>
      )}
    </div>
  );
}
