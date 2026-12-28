"use client";

/**
 * Une conversation privée, présentée comme Telegram, rafraîchie toutes les 5 s. Messages gardés par OM, pas sur la blockchain.
 * - En-tête : retour, photo, nom, « en ligne » ou « vu à », menu.
 * - Bulles avec l'heure et les coches dedans (une coche : envoyé, deux : lu), jours en pastilles, liens cliquables.
 * - Bouton pour redescendre quand on remonte ; barre de saisie arrondie avec stickers et GIF.
 */
import { thumb } from "@/lib/thumb";
import { SaveStickerRow } from "@/components/social/sticker-save";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, Check, CheckCheck, ChevronDown, Copy, CornerUpLeft, MoreVertical, Smile, User, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { isOnline, lastSeen } from "@/lib/last-seen";
import { Mirage } from "@/components/shared/mirage";
import { GifSheet, type Gif } from "@/components/social/thread-replies";
import { firstLink, Linkified } from "@/components/shared/linkified";
import { LinkCard } from "@/components/social/link-card";
import { AttachButton, FileBubble } from "@/components/messages/file-bubble";
import { parseFile, type ChatFile } from "@/lib/chat-files";
import { parseAudio, type ChatAudio } from "@/lib/chat-extras";
import { QuotedBlock, ReplyBar, SwipeRow, type Quote } from "@/components/messages/reply";
import { AudioBubble, MicButton, VoiceBar } from "@/components/messages/voice";
import { DeleteRow } from "@/components/messages/delete-row";

type Msg = { id: string; mine: boolean; text: string; at: string; read: boolean; reply?: { id: string; mine: boolean; text: string } };
type Peer = { wallet: string; name: string | null; username?: string | null; avatar: string | null; lastSeen?: string | null };
const MAX = 1000;
/** Un GIF ou un sticker est gardé comme « gif:<lien> » */
const gifOf = (t: string) => (/^gif:(https:\/\/media\d*\.giphy\.com\/media\/\S+|\/stickers\/omero\/[a-z0-9-]+\.webp|\/api\/stickers\/[0-9a-f-]{36}\/img)$/.test(t) ? t.slice(4) : null);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toDateString();
export function Conversation({ wallet }: { wallet: string }) {
  const { tr, lang } = useT();
  const { isAuthenticated } = useAuth();
  const [peer, setPeer] = useState<Peer | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [block, setBlock] = useState<"not_mutual" | "closed" | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifsOn, setGifsOn] = useState(false);
  const [menu, setMenu] = useState(false);
  const [picked, setPicked] = useState<Msg | null>(null);
  const [away, setAway] = useState(false);
  const [replyTo, setReplyTo] = useState<Quote | null>(null);
  const [recording, setRecording] = useState(false);
  // GIF disponibles seulement si le serveur a une clé GIPHY
  useEffect(() => { fetch("/api/gifs?q=").then((r) => r.json()).then((j) => setGifsOn(!!j.enabled)).catch(() => {}); }, []);
  const list = useRef<HTMLDivElement>(null);
  // Écran fixe : seule la liste défile ; sur téléphone la barre de saisie reste au-dessus du clavier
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
  const lastAt = useRef("");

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

  const toBottom = (smooth = false) => { const l = list.current; if (l) l.scrollTo({ top: l.scrollHeight, behavior: smooth ? "smooth" : "auto" }); };
  // Descend en bas quand un message arrive, sauf si on est en train de relire plus haut
  useEffect(() => {
    // Une suppression ne fait pas descendre : seulement un message plus récent
    const at = msgs?.at(-1)?.at ?? "";
    if (at > lastAt.current) { const first = !lastAt.current; lastAt.current = at; if (first || !away) toBottom(); }
  }, [msgs, away]);

  async function send(g?: Gif, file?: ChatFile, audio?: ChatAudio) {
    const t = text.trim();
    if ((!t && !g && !file && !audio) || sending) return;
    setSending(true);
    const r = await fetch(`/api/messages/${encodeURIComponent(wallet)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ replyTo: replyTo?.id, ...(audio ? { audio } : file ? { file } : g ? { gif: g.url } : { text: t }) }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setSending(false);
    if (!r?.ok) { toast.error(tr(j?.error ?? "Could not send right now")); return; }
    if (!g && !file && !audio) setText("");
    setReplyTo(null);
    setAway(false);
    setMsgs((m) => [...(m ?? []), j.message]);
  }

  async function remove(m: Msg) {
    const r = await fetch(`/api/messages/${encodeURIComponent(wallet)}?id=${m.id}`, { method: "DELETE" }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error(tr(j?.error ?? "Could not delete right now")); return; }
    setPicked(null);
    setMsgs((l) => l?.filter((x) => x.id !== m.id) ?? l);
    if (replyTo?.id === m.id) setReplyTo(null);
    toast.success(tr("Message deleted"));
  }

  const goTo = (mid: string) => {
    const el = document.getElementById(`m-${mid}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.animate([{ background: "rgba(52,164,241,.25)" }, { background: "transparent" }], { duration: 1200 });
  };

  if (!isAuthenticated) {
    return <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>;
  }

  const name = peer?.name ?? shortAddress(wallet);
  const quoteOf = (m: Msg): Quote => ({ id: m.id, name: m.mine ? tr("You") : name, text: m.text.startsWith("gif:") ? "GIF" : m.text.startsWith("aud:") ? "Voice message" : parseFile(m.text)?.name ?? m.text.replace(/\s+/g, " ").slice(0, 120) });
  const online = isOnline(peer?.lastSeen);
  const day = (iso: string) => {
    const d = new Date(iso);
    if (d.toDateString() === new Date().toDateString()) return tr("Today");
    if (d.toDateString() === new Date(Date.now() - 86_400_000).toDateString()) return tr("Yesterday");
    return d.toLocaleDateString(lang || undefined, { month: "long", day: "numeric" });
  };

  return (
    <div
      style={vv ? ({ "--vvh": `${vv.h}px`, "--vvt": `${vv.top}px` } as React.CSSProperties) : undefined}
      className="fixed inset-x-0 top-[var(--vvt,0px)] z-[60] flex h-[var(--vvh,100dvh)] flex-col overflow-hidden bg-background md:relative md:inset-auto md:top-auto md:z-auto md:h-[calc(100dvh-6rem)] md:rounded-2xl md:border md:border-border"
    >
      {/* Fond à motifs Omero, en traits discrets */}
      <div aria-hidden className="chat-doodles pointer-events-none absolute inset-0" />

      {/* En-tête comme Telegram */}
      <div className="relative z-10 flex shrink-0 items-center gap-2 border-b border-border bg-background/95 px-2 pb-2 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur">
        <Link href="/messages" aria-label={tr("Back")} className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-[22px]" /></Link>
        <Link href={`/profile/${encodeURIComponent(wallet)}`} className="flex min-w-0 flex-1 items-center gap-3">
          <span className="relative shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumb(avatarOr(peer?.avatar ?? null), 44)} alt="" className="size-11 rounded-full object-cover" />
            {online && <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background bg-[#2fbf71]" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-semibold leading-tight">{name}</span>
            <span className={`block truncate text-[13.5px] ${online ? "text-[#34a4f1]" : "text-muted-foreground"}`}>{peer ? lastSeen(peer.lastSeen, tr, lang) : " "}</span>
          </span>
        </Link>
        <div className="relative">
          <button onClick={() => setMenu((v) => !v)} aria-label={tr("More")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><MoreVertical className="size-5" /></button>
          {menu && (
            <div className="absolute right-0 top-11 z-30 w-52 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
              <Link href={`/profile/${encodeURIComponent(wallet)}`} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] hover:bg-muted"><User className="size-[18px]" />{tr("View profile")}</Link>
              <button onClick={() => { setMenu(false); void navigator.clipboard?.writeText(wallet); toast.success(tr("Address copied")); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14.5px] hover:bg-muted"><Copy className="size-[18px]" />{tr("Copy address")}</button>
            </div>
          )}
        </div>
      </div>

      {/* Seule cette liste défile */}
      <div
        ref={list}
        onClick={() => menu && setMenu(false)}
        onScroll={(e) => { const l = e.currentTarget; setAway(l.scrollHeight - l.scrollTop - l.clientHeight > 240); }}
        className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden overscroll-contain px-2.5"
      >
        <div className="flex min-h-full flex-col justify-end gap-[3px] py-3">
          {msgs === null ? (
            <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
          ) : msgs.length === 0 ? (
            <p className="mx-auto my-12 rounded-full bg-card/90 px-4 py-2 text-center text-[13px] text-muted-foreground">{tr("Say hello to {name}.", { name })}</p>
          ) : msgs.map((m, i) => {
            const prev = msgs[i - 1], next = msgs[i + 1];
            const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
            const lastOfRun = !next || next.mine !== m.mine || dayKey(next.at) !== dayKey(m.at);
            const g = gifOf(m.text);
            const ticks = m.mine && (m.read ? <CheckCheck className="size-[15px]" /> : <Check className="size-[15px]" />);
            return (
              <div key={m.id}>
                {newDay && <div className="sticky top-1 z-[1] my-2 flex justify-center"><span className="rounded-full bg-card/90 px-3 py-1 text-[12.5px] font-semibold text-muted-foreground shadow-sm backdrop-blur">{day(m.at)}</span></div>}
                <SwipeRow onReply={() => !block && setReplyTo(quoteOf(m))}>
                <div id={`m-${m.id}`} className={`flex rounded-xl ${m.mine ? "justify-end" : "justify-start"} ${lastOfRun ? "mb-1.5" : ""}`}>
                  {g ? (
                    // GIF ou sticker : sans bulle, l'heure posée dessus (comme Telegram)
                    <button onClick={() => setPicked(m)} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={g} alt="GIF" loading="lazy" onLoad={() => { if (i === msgs.length - 1 && !away) toBottom(); }} className="max-h-[200px] max-w-[200px] rounded-2xl object-contain" />
                      <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded-full bg-black/50 px-1.5 text-[11px] text-white">{hhmm(m.at)}{ticks}</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => setPicked(m)}
                      className={`max-w-[min(82%,480px)] rounded-[18px] px-3 pb-1.5 pt-1.5 text-left shadow-sm ${m.mine ? `bg-[#2b5278] text-white ${lastOfRun ? "rounded-br-[6px]" : ""}` : `bg-card text-foreground ${lastOfRun ? "rounded-bl-[6px]" : ""}`}`}
                    >
                      {m.reply && <QuotedBlock q={{ id: m.reply.id, name: m.reply.text ? (m.reply.mine ? tr("You") : name) : tr("Message"), text: m.reply.text }} mine={m.mine} onGo={goTo} />}
                      {parseAudio(m.text) ? <AudioBubble a={parseAudio(m.text)!} mine={m.mine} /> : parseFile(m.text) ? <FileBubble f={parseFile(m.text)!} mine={m.mine} /> : <span className="whitespace-pre-wrap break-words text-[15.5px] leading-[1.35] [overflow-wrap:anywhere]"><Linkified text={m.text} linkClass={m.mine ? "text-white" : "text-[#34a4f1]"} /></span>}
                      {!parseAudio(m.text) && !parseFile(m.text) && firstLink(m.text) && <LinkCard url={firstLink(m.text)!} variant="bubble" mine={m.mine} />}
                      {/* Heure et coches dans la bulle, en bas à droite */}
                      <span className={`float-right ml-2.5 mt-1.5 flex translate-y-0.5 items-center gap-1 text-[11px] ${m.mine ? (m.read ? "text-[#7cc4ff]" : "text-white/65") : "text-muted-foreground"}`}>
                        <span className={m.mine ? "text-white/65" : ""}>{hhmm(m.at)}</span>{ticks}
                      </span>
                    </button>
                  )}
                </div>
                </SwipeRow>
              </div>
            );
          })}
        </div>
      </div>

      {/* Redescendre en bas */}
      {away && (
        <button onClick={() => { setAway(false); toBottom(true); }} aria-label={tr("Scroll to bottom")} className="absolute bottom-[calc(max(8px,env(safe-area-inset-bottom))+68px)] right-3 z-20 flex size-11 items-center justify-center rounded-full border border-border bg-card shadow-lg">
          <ChevronDown className="size-6 text-muted-foreground" />
        </button>
      )}

      {/* Barre de saisie */}
      <div className="relative z-10 shrink-0 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2">
        {block ? (
          <p className="rounded-2xl bg-card px-4 py-3 text-center text-[13px] text-muted-foreground">
            {block === "closed" ? tr("This person does not accept messages") : tr("You can only message people who follow you back")}
          </p>
        ) : (
          <>
            {replyTo && <ReplyBar q={replyTo} onClose={() => setReplyTo(null)} />}
            {recording ? (
              <VoiceBar onCancel={() => setRecording(false)} onSend={async (a) => { await send(undefined, undefined, a); setRecording(false); }} />
            ) : (
              <div className="flex items-end gap-1.5">
                <div className="flex min-h-12 flex-1 items-end rounded-[24px] border border-border bg-card shadow-sm">
                  <button onClick={() => setGifOpen(true)} aria-label={tr("Stickers")} className="flex size-12 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"><Smile className="size-[26px]" /></button>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, MAX))}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
                    onFocus={() => setTimeout(() => { if (!away) toBottom(); }, 300)}
                    rows={1}
                    placeholder={tr("Message")}
                    className="max-h-32 min-h-12 flex-1 resize-none bg-transparent py-3 pr-1 text-[16px] outline-none"
                  />
                  <AttachButton onFile={(f) => send(undefined, f)} className="size-12" />
                </div>
                {text.trim() ? (
                  <button onClick={() => send()} disabled={sending} aria-label={tr("Send")} className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#34a4f1] text-white shadow-sm disabled:opacity-40">
                    {sending ? <Mirage className="size-4" /> : <ArrowUp className="size-[22px]" strokeWidth={2.6} />}
                  </button>
                ) : <MicButton onClick={() => setRecording(true)} className="size-12 shadow-sm" />}
              </div>
            )}
          </>
        )}
      </div>

      {/* Toucher un message : répondre, copier, supprimer */}
      {picked && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setPicked(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-t-[22px] bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:rounded-[22px]">
            <p className="px-3 pb-2 pt-1 text-[13px] text-muted-foreground">{new Date(picked.at).toLocaleString(lang || undefined, { dateStyle: "medium", timeStyle: "short" })}{picked.mine ? ` · ${tr(picked.read ? "Seen" : "Sent")}` : ""}</p>
            {!block && <button onClick={() => { setReplyTo(quoteOf(picked)); setPicked(null); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><CornerUpLeft className="size-5" />{tr("Reply")}</button>}
            {gifOf(picked.text) && <SaveStickerRow url={gifOf(picked.text)!} onDone={() => setPicked(null)} />}
            {!gifOf(picked.text) && !parseAudio(picked.text) && <button onClick={() => { void navigator.clipboard?.writeText(picked.text); setPicked(null); toast.success(tr("Copied")); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><Copy className="size-5" />{tr("Copy")}</button>}
            {picked.mine && <DeleteRow key={picked.id} onDelete={() => remove(picked)} />}
            <button onClick={() => setPicked(null)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><X className="size-5" />{tr("Close")}</button>
          </div>
        </div>
      )}
      {gifOpen && <GifSheet giphy={gifsOn} onClose={() => setGifOpen(false)} onPick={(g) => { setGifOpen(false); void send(g); }} />}
    </div>
  );
}
