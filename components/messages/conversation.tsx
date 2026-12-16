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
import { GifIcon, GifSheet, type Gif } from "@/components/social/thread-replies";

type Msg = { id: string; mine: boolean; text: string; at: string; read: boolean };
type Peer = { wallet: string; name: string | null; avatar: string | null };
const MAX = 1000;
/** Un GIF ou un sticker GIPHY est gardé comme « gif:<lien> » */
const gifOf = (t: string) => (/^gif:(https:\/\/media\d*\.giphy\.com\/media\/\S+|\/stickers\/omero\/[a-z0-9-]+\.webp)$/.test(t) ? t.slice(4) : null);

export function Conversation({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [peer, setPeer] = useState<Peer | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [block, setBlock] = useState<"not_mutual" | "closed" | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifsOn, setGifsOn] = useState(false);
  // GIF disponibles seulement si le serveur a une clé GIPHY
  useEffect(() => { fetch("/api/gifs?q=").then((r) => r.json()).then((j) => setGifsOn(!!j.enabled)).catch(() => {}); }, []);
  const end = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // Écran de discussion fixe (comme X) : la page ne bouge plus, seule la liste des messages défile.
  // Sur téléphone, la hauteur suit la zone visible : la barre de saisie reste juste au-dessus du clavier.
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    const on = () => v && setVv({ h: v.height, top: v.offsetTop });
    on();
    v?.addEventListener("resize", on); v?.addEventListener("scroll", on);
    const html = document.documentElement, prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => { v?.removeEventListener("resize", on); v?.removeEventListener("scroll", on); html.style.overflow = prev; };
  }, []);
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

  // Descend en bas quand un message arrive (dans la liste seulement)
  useEffect(() => {
    if (msgs && msgs.length !== count.current) { count.current = msgs.length; const l = list.current; if (l) l.scrollTop = l.scrollHeight; }
  }, [msgs]);

  async function send(g?: Gif) {
    const t = text.trim();
    if ((!t && !g) || sending) return;
    setSending(true);
    const r = await fetch(`/api/messages/${encodeURIComponent(wallet)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(g ? { gif: g.url } : { text: t }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setSending(false);
    if (!r?.ok) { toast.error(tr(j?.error ?? "Could not send right now")); return; }
    if (!g) setText("");
    setMsgs((m) => [...(m ?? []), j.message]);
  }

  if (!isAuthenticated) {
    return <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>;
  }

  const name = peer?.name ?? shortAddress(wallet);
  return (
    <div
      style={vv ? ({ "--vvh": `${vv.h}px`, "--vvt": `${vv.top}px` } as React.CSSProperties) : undefined}
      className="fixed inset-x-0 top-[var(--vvt,0px)] z-[60] flex h-[var(--vvh,100dvh)] flex-col overflow-hidden bg-background md:relative md:inset-auto md:top-auto md:z-auto md:h-[calc(100dvh-6rem)] md:rounded-2xl md:border md:border-border"
    >
      {/* Fond à motifs : Omero et petits dessins d'OM, en traits discrets (suit le thème clair / sombre) */}
      <div aria-hidden className="chat-doodles pointer-events-none absolute inset-0" />

      {/* En-tête fixe */}
      <div className="relative z-10 flex shrink-0 items-center gap-3 border-b border-border bg-background/90 px-3 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] backdrop-blur">
        <Link href="/messages" aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></Link>
        <Link href={`/profile/${encodeURIComponent(wallet)}`} className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatarOr(peer?.avatar ?? null)} alt="" className="size-10 shrink-0 rounded-full object-cover" />
          <span className="truncate text-[16px] font-bold">{name}</span>
        </Link>
      </div>

      {/* Seule cette liste défile, et seulement si les messages dépassent ; jamais de gauche à droite */}
      <div ref={list} className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden overscroll-contain px-4">
        <div className="flex min-h-full flex-col justify-end space-y-2 py-4">
          {msgs === null ? (
            <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
          ) : msgs.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">{tr("Say hello to {name}.", { name })}</p>
          ) : msgs.map((m, i) => {
            const last = i === msgs.length - 1;
            return (
              <div key={m.id} className={`flex flex-col ${m.mine ? "items-end" : "items-start"}`}>
                {gifOf(m.text) ? (
                  // GIF ou sticker : affiché tel quel, sans bulle (comme Telegram)
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={gifOf(m.text)!} alt="GIF" loading="lazy" onLoad={() => { const l = list.current; if (l && last) l.scrollTop = l.scrollHeight; }} className="max-h-[220px] max-w-[70%] rounded-2xl object-contain" />
                ) : (
                  <p className={`max-w-[80%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[22px] px-4 py-2.5 text-[15px] ${m.mine ? "rounded-br-md bg-foreground text-background" : "rounded-bl-md bg-muted text-foreground"}`}>{m.text}</p>
                )}
                {last && m.mine && <span className="mt-1 text-[11px] text-muted-foreground">{m.read ? tr("Seen") : tr("Sent")}</span>}
              </div>
            );
          })}
          <div ref={end} />
        </div>
      </div>

      {/* Barre de saisie fixe en bas (au-dessus du clavier) */}
      <div className="relative z-10 shrink-0 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2">
        {block ? (
          <p className="rounded-2xl bg-muted px-4 py-3 text-center text-[13px] text-muted-foreground">
            {block === "closed" ? tr("This person does not accept messages") : tr("You can only message people who follow you back")}
          </p>
        ) : (
          <div className="flex items-end gap-2 rounded-[26px] border border-border bg-card p-1.5">
            {(
              <button onClick={() => setGifOpen(true)} aria-label="GIF" className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><GifIcon /></button>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              onFocus={() => setTimeout(() => { const l = list.current; if (l) l.scrollTop = l.scrollHeight; }, 300)}
              rows={1}
              placeholder={tr("Write a message")}
              className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[16px] outline-none"
            />
            <button onClick={() => send()} disabled={!text.trim() || sending} aria-label={tr("Send")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40">
              {sending ? <Mirage className="size-4" /> : <ArrowUp className="size-5" />}
            </button>
          </div>
        )}
      </div>
      {gifOpen && <GifSheet giphy={gifsOn} onClose={() => setGifOpen(false)} onPick={(g) => { setGifOpen(false); void send(g); }} />}
    </div>
  );
}
