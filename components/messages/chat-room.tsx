"use client";

/**
 * Groupe ou chaîne de diffusion, présenté comme Telegram, rafraîchi toutes les 5 s.
 * - En-tête : retour, photo, nom, membres ou abonnés ; message épinglé juste dessous.
 * - Groupe : bulles avec le nom (et « Admin ») au-dessus, photo en bas de chaque série, « X a rejoint le groupe ».
 * - Chaîne : publications avec le nom de la chaîne, réactions, vues et heure ; seuls les admins publient.
 * - Toucher un message : réactions, épingler (admins), copier, supprimer (auteur et admins).
 */
import { thumb } from "@/lib/thumb";
import { SaveStickerRow } from "@/components/social/sticker-save";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, Copy, CornerUpLeft, Eye, Flame, Heart, Laugh, Link2, LogOut, MoreVertical, Pin, PinOff, Smile, ThumbsUp, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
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

type Rx = "heart" | "fire" | "laugh" | "up";
type Msg = { id: string; sender: string; name: string | null; avatar: string | null; admin?: boolean; mine: boolean; text: string; at: string; reactions: Partial<Record<Rx, number>>; myReactions: Rx[]; views?: number; reply?: { id: string; name: string | null; sender: string; text: string } };
type Chat = { id: string; kind: "group" | "channel"; name: string; description: string | null; avatar_url: string | null; member_count: number; role: string | null; canPost: boolean };
const MAX = 2000;
const RX: { k: Rx; Icon: typeof Heart; c: string }[] = [
  { k: "heart", Icon: Heart, c: "text-[#ff4d6d]" }, { k: "fire", Icon: Flame, c: "text-[#ff8a00]" },
  { k: "laugh", Icon: Laugh, c: "text-[#f5c518]" }, { k: "up", Icon: ThumbsUp, c: "text-[#34a4f1]" },
];
const gifOf = (t: string) => (/^gif:(https:\/\/media\d*\.giphy\.com\/media\/\S+|\/stickers\/omero\/[a-z0-9-]+\.webp|\/api\/stickers\/[0-9a-f-]{36}\/img)$/.test(t) ? t.slice(4) : null);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toDateString();
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(n));
/** Couleur du nom, tirée de l'adresse (comme les noms colorés de Telegram) */
const NAME_COLORS = ["#ff7a59", "#f5a623", "#34a4f1", "#9b6bff", "#2fbf71", "#ff5fa2", "#22c3d6"];
const nameColor = (w: string) => NAME_COLORS[[...w].reduce((a, c) => a + c.charCodeAt(0), 0) % NAME_COLORS.length];

/** Photo du groupe ou de la chaîne ; sans photo, pastille avec l'initiale, couleur tirée du nom (comme Telegram) */
export function ChatAvatar({ name, src, size = 40 }: { name: string; kind?: "group" | "channel"; src?: string | null; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" style={{ width: size, height: size }} className="shrink-0 rounded-full bg-muted object-cover" />;
  const hues = [12, 28, 200, 260, 150, 330, 45];
  const h = hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return (
    <span style={{ width: size, height: size, background: `linear-gradient(160deg, hsl(${h} 75% 58%), hsl(${h} 70% 42%))` }} className="relative flex shrink-0 items-center justify-center rounded-full text-white">
      <span style={{ fontSize: size * 0.42 }} className="font-bold">{(name.trim()[0] ?? "?").toUpperCase()}</span>
    </span>
  );
}

export function ChatRoom({ id }: { id: string }) {
  const { tr, lang } = useT();
  const { isAuthenticated } = useAuth();
  const [chat, setChat] = useState<Chat | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [pinned, setPinned] = useState<{ id: string; text: string } | null>(null);
  const [replyTo, setReplyTo] = useState<Quote | null>(null);
  const [recording, setRecording] = useState(false);
  const [missing, setMissing] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [joining, setJoining] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifsOn, setGifsOn] = useState(false);
  const [menu, setMenu] = useState(false);
  const [picked, setPicked] = useState<Msg | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lastAt = useRef("");
  // Écran fixe comme les messages privés : la barre de saisie reste au-dessus du clavier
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
  useEffect(() => { fetch("/api/gifs?q=").then((r) => r.json()).then((j) => setGifsOn(!!j.enabled)).catch(() => {}); }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    const load = () => fetch(`/api/chats/${encodeURIComponent(id)}`, { cache: "no-store" }).then(async (r) => {
      if (r.status === 404) { if (!off) setMissing(true); return; }
      const j = await r.json();
      if (off || j.error) return;
      setChat(j.chat); setMsgs(j.messages ?? []); setPinned(j.pinned ?? null);
      window.dispatchEvent(new CustomEvent("messages-read"));
    }).catch(() => { if (!off) setMsgs((m) => m ?? []); });
    load();
    const t = setInterval(load, 5_000);
    return () => { off = true; clearInterval(t); };
  }, [id, isAuthenticated]);

  useEffect(() => {
    // Une suppression ne fait pas descendre : seulement un message plus récent
    const at = msgs?.at(-1)?.at ?? "";
    if (at > lastAt.current) { lastAt.current = at; const l = list.current; if (l) l.scrollTop = l.scrollHeight; }
  }, [msgs]);

  async function act(body: object) {
    const r = await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error(tr(j?.error ?? "Something went wrong")); return null; }
    return j;
  }
  async function send(g?: Gif, file?: ChatFile, audio?: ChatAudio) {
    const t = text.trim();
    if ((!t && !g && !file && !audio) || sending) return;
    setSending(true);
    const rt = replyTo?.id;
    const j = await act({ action: "send", replyTo: rt, ...(audio ? { audio } : file ? { file } : g ? { gif: g.url } : { text: t }) });
    setSending(false);
    if (!j) return;
    setReplyTo(null);
    if (!g && !file && !audio) setText("");
    setMsgs((m) => [...(m ?? []), j.message]);
  }
  async function join() {
    setJoining(true);
    const j = await act({ action: "join" });
    setJoining(false);
    if (j) setChat((c) => c && { ...c, role: "member", canPost: c.kind === "group", member_count: j.members ?? c.member_count + 1 });
  }
  async function leave() {
    setMenu(false);
    const j = await act({ action: "leave" });
    if (j) setChat((c) => c && { ...c, role: null, canPost: false, member_count: j.members ?? Math.max(0, c.member_count - 1) });
  }
  function invite() {
    setMenu(false);
    void navigator.clipboard?.writeText(`${location.origin}/messages/c/${id}`);
    toast.success(tr("Invite link copied"));
  }
  async function react(m: Msg, k: Rx) {
    setPicked(null);
    if (!chat?.role) { toast.error(tr(chat?.kind === "channel" ? "Subscribe to react" : "Join the group to react")); return; }
    const on = !m.myReactions.includes(k);
    const patch = (x: Msg): Msg => x.id !== m.id ? x : { ...x, myReactions: on ? [...x.myReactions, k] : x.myReactions.filter((y) => y !== k), reactions: { ...x.reactions, [k]: Math.max(0, (x.reactions[k] ?? 0) + (on ? 1 : -1)) } };
    setMsgs((l) => l?.map(patch) ?? l);
    await act({ action: "react", messageId: m.id, kind: k });
  }
  async function pin(m: Msg | null) {
    setPicked(null);
    if (await act({ action: "pin", messageId: m?.id ?? null })) setPinned(m ? { id: m.id, text: quoteOf(m).text } : null);
  }
  async function remove(m: Msg) {
    if (!(await act({ action: "delete", messageId: m.id }))) return;
    setPicked(null);
    setMsgs((l) => l?.filter((x) => x.id !== m.id) ?? l);
    if (pinned?.id === m.id) setPinned(null);
    if (replyTo?.id === m.id) setReplyTo(null);
    toast.success(tr("Message deleted"));
  }
  const quoteOf = (m: Msg): Quote => ({ id: m.id, name: m.mine ? tr("You") : m.name ?? shortAddress(m.sender), text: m.text.startsWith("gif:") ? "GIF" : m.text.startsWith("aud:") ? "Voice message" : parseFile(m.text)?.name ?? m.text.replace(/\s+/g, " ").slice(0, 120) });
  function goTo(mid: string) {
    const el = document.getElementById(`m-${mid}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.animate([{ background: "rgba(52,164,241,.25)" }, { background: "transparent" }], { duration: 1200 });
  }

  if (!isAuthenticated) {
    return <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>;
  }
  if (missing) return <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("This group or channel does not exist.")}</p>;

  const isChannel = chat?.kind === "channel";
  const isAdmin = chat?.role === "owner" || chat?.role === "admin";
  const day = (iso: string) => {
    const d = new Date(iso), today = new Date();
    if (d.toDateString() === today.toDateString()) return tr("Today");
    return d.toLocaleDateString(lang || undefined, { month: "long", day: "numeric" });
  };

  return (
    <div
      style={vv ? ({ "--vvh": `${vv.h}px`, "--vvt": `${vv.top}px` } as React.CSSProperties) : undefined}
      className="fixed inset-x-0 top-[var(--vvt,0px)] z-[60] flex h-[var(--vvh,100dvh)] flex-col overflow-hidden bg-background md:relative md:inset-auto md:top-auto md:z-auto md:h-[calc(100dvh-6rem)] md:rounded-2xl md:border md:border-border"
    >
      <div aria-hidden className="chat-doodles pointer-events-none absolute inset-0" />

      {/* En-tête comme Telegram */}
      <div className="relative z-10 shrink-0 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-center gap-2 px-2 pb-2 pt-[max(8px,env(safe-area-inset-top))]">
          <Link href="/messages" aria-label={tr("Back")} className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-[22px]" /></Link>
          {chat ? (
            <>
              {/* Toucher le nom ouvre la fiche (membres, GIF, liens) */}
              <Link href={`/messages/c/${id}/info`} className="flex min-w-0 flex-1 items-center gap-2">
                <ChatAvatar name={chat.name} src={chat.avatar_url} size={40} />
                <div className="min-w-0 flex-1 pl-1">
                  <p className="truncate text-[17px] font-semibold leading-tight">{chat.name}</p>
                  <p className="truncate text-[13px] text-muted-foreground">{tr(isChannel ? "{n} subscribers" : "{n} members", { n: chat.member_count })}</p>
                </div>
              </Link>
              <div className="relative">
                <button onClick={() => setMenu((v) => !v)} aria-label={tr("More")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><MoreVertical className="size-5" /></button>
                {menu && (
                  <div className="absolute right-0 top-11 z-30 w-56 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
                    <button onClick={invite} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14.5px] hover:bg-muted"><Link2 className="size-[18px]" />{tr("Copy invite link")}</button>
                    {chat.role && chat.role !== "owner" && <button onClick={leave} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14.5px] text-down hover:bg-muted"><LogOut className="size-[18px]" />{tr(isChannel ? "Unsubscribe" : "Leave the group")}</button>}
                  </div>
                )}
              </div>
            </>
          ) : <div className="flex-1" />}
        </div>
        {/* Message épinglé */}
        {pinned && (
          <div className="flex items-center gap-2.5 border-t border-border px-3 py-1.5">
            <button onClick={() => goTo(pinned.id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
              <span aria-hidden className="h-8 w-[3px] shrink-0 rounded-full bg-[#34a4f1]" />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-[#34a4f1]">{tr("Pinned Message")}</span>
                <span className="block truncate text-[13.5px] text-muted-foreground">{pinned.text}</span>
              </span>
            </button>
            {isAdmin ? (
              <button onClick={() => pin(null)} aria-label={tr("Unpin")} className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-[18px]" /></button>
            ) : <Pin className="size-4 text-muted-foreground" />}
          </div>
        )}
      </div>

      <div ref={list} onClick={() => menu && setMenu(false)} className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden overscroll-contain px-2.5">
        <div className="flex min-h-full flex-col justify-end gap-1 py-3">
          {chat?.description && <p className="mx-auto mb-2 max-w-[85%] rounded-2xl bg-card/90 px-4 py-2.5 text-center text-[13px] text-muted-foreground shadow-sm">{chat.description}</p>}
          {msgs === null ? (
            <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
          ) : chat?.kind === "group" && !chat.role ? (
            <p className="mx-auto my-12 rounded-full bg-card/90 px-4 py-2 text-center text-[13px] text-muted-foreground">{tr("Join the group to read and write messages.")}</p>
          ) : msgs.length === 0 ? (
            <p className="mx-auto my-12 rounded-full bg-card/90 px-4 py-2 text-center text-[13px] text-muted-foreground">{tr(isChannel ? "No posts yet." : "No messages yet. Say hello!")}</p>
          ) : msgs.map((m, i) => {
            const prev = msgs[i - 1], next = msgs[i + 1];
            const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
            const dateChip = newDay && (
              <div className="sticky top-1 z-[1] my-2 flex justify-center"><span className="rounded-full bg-card/90 px-3 py-1 text-[12.5px] font-semibold text-muted-foreground shadow-sm backdrop-blur">{day(m.at)}</span></div>
            );
            // Message système : « X a rejoint le groupe »
            if (m.text === "sys:joined") return (
              <div key={m.id}>{dateChip}<div className="my-1 flex justify-center"><span className="rounded-full bg-card/90 px-3 py-1 text-[12.5px] text-muted-foreground shadow-sm">{tr("{name} joined the group", { name: m.name ?? shortAddress(m.sender) })}</span></div></div>
            );
            const g = gifOf(m.text);
            const sameRunPrev = prev && prev.sender === m.sender && !newDay && prev.text !== "sys:joined";
            const lastOfRun = !next || next.sender !== m.sender || dayKey(next.at) !== dayKey(m.at) || next.text === "sys:joined";
            const right = !isChannel && m.mine;
            const showName = !right && (isChannel || !sameRunPrev);
            const rx = RX.filter((r) => (m.reactions[r.k] ?? 0) > 0);
            const meta = (
              <span className={`ml-auto flex shrink-0 items-center gap-1 pl-2 text-[11px] ${right ? "text-white/70" : "text-muted-foreground"}`}>
                {m.views != null && <><Eye className="size-3" />{compact(m.views)}</>}
                <span>{hhmm(m.at)}</span>
              </span>
            );
            return (
              <div key={m.id}>
                {dateChip}
                <SwipeRow onReply={() => chat?.canPost && setReplyTo(quoteOf(m))}>
                <div id={`m-${m.id}`} className={`flex items-end gap-1.5 rounded-xl ${right ? "justify-end" : "justify-start"} ${lastOfRun ? "mb-1.5" : ""}`}>
                  {/* Photo en bas de chaque série (groupe) */}
                  {!right && !isChannel && (lastOfRun
                    ? <Link href={`/profile/${m.sender}`} className="shrink-0">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={thumb(avatarOr(m.avatar), 36)} alt="" className="size-9 rounded-full object-cover" /></Link>
                    : <span className="w-9 shrink-0" />)}
                  <button
                    onClick={() => setPicked(m)}
                    className={`relative max-w-[min(82%,460px)] text-left ${g ? "" : `rounded-[18px] px-3 pb-1.5 pt-1.5 shadow-sm ${right ? `bg-[#2b5278] text-white ${lastOfRun ? "rounded-br-[6px]" : ""}` : `bg-card text-foreground ${lastOfRun ? "rounded-bl-[6px]" : ""}`}`}`}
                  >
                    {showName && !g && (
                      <span className="flex items-center gap-3">
                        <span className="truncate text-[14px] font-semibold" style={{ color: isChannel ? "#34a4f1" : nameColor(m.sender) }}>{isChannel ? chat?.name : m.name ?? shortAddress(m.sender)}</span>
                        {!isChannel && m.admin && <span className="ml-auto text-[12px] text-muted-foreground">{tr("Admin")}</span>}
                      </span>
                    )}
                    {m.reply && !g && <QuotedBlock q={{ id: m.reply.id, name: m.reply.sender === "" ? tr("Message") : m.reply.name ?? shortAddress(m.reply.sender), text: m.reply.text }} mine={right} color={m.reply.sender ? nameColor(m.reply.sender) : undefined} onGo={goTo} />}
                    {g ? (
                      <span className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={g} alt="GIF" loading="lazy" onLoad={() => { const l = list.current; if (l && i === msgs.length - 1) l.scrollTop = l.scrollHeight; }} className="max-h-[200px] max-w-[200px] rounded-2xl object-contain" />
                        <span className="mt-0.5 flex justify-end"><span className="rounded-full bg-black/45 px-1.5 text-[11px] text-white">{m.views != null ? `${compact(m.views)} · ` : ""}{hhmm(m.at)}</span></span>
                      </span>
                    ) : (
                      <>
                        {parseAudio(m.text) ? <AudioBubble a={parseAudio(m.text)!} mine={right} /> : parseFile(m.text) ? <FileBubble f={parseFile(m.text)!} mine={right} /> : <span className="whitespace-pre-wrap break-words text-[15.5px] leading-[1.35] [overflow-wrap:anywhere]"><Linkified text={m.text} linkClass={right ? "text-white" : "text-[#34a4f1]"} /></span>}
                        {!parseAudio(m.text) && !parseFile(m.text) && firstLink(m.text) && <LinkCard url={firstLink(m.text)!} variant="bubble" mine={right} />}
                        {rx.length === 0 && <span className="float-right mt-1.5">{meta}</span>}
                        {rx.length > 0 && (
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {rx.map(({ k, Icon, c }) => (
                              <span key={k} onClick={(e) => { e.stopPropagation(); void react(m, k); }} className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px] font-semibold ${m.myReactions.includes(k) ? "bg-[#34a4f1] text-white" : right ? "bg-white/15" : "bg-muted"}`}>
                                <Icon className={`size-3.5 ${m.myReactions.includes(k) ? "" : c}`} fill="currentColor" />{m.reactions[k]}
                              </span>
                            ))}
                            {meta}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                </div>
                </SwipeRow>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bas : rejoindre, ou écrire (groupe), ou publier (admins d'une chaîne) */}
      <div className={`relative z-10 shrink-0 bg-background/95 backdrop-blur ${chat && chat.role && !chat.canPost ? "pb-[env(safe-area-inset-bottom)]" : "border-t border-border px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2"}`}>
        {!chat ? null : !chat.role ? (
          <button onClick={join} disabled={joining} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[16px] font-semibold text-[#34a4f1] hover:bg-muted disabled:opacity-50">
            {joining && <Mirage className="size-4" />}{tr(isChannel ? "Subscribe" : "Join the group")}
          </button>
        ) : !chat.canPost ? null : (
          <>
            {replyTo && <ReplyBar q={replyTo} onClose={() => setReplyTo(null)} />}
            {recording ? (
              <VoiceBar size="size-11" onCancel={() => setRecording(false)} onSend={async (a) => { await send(undefined, undefined, a); setRecording(false); }} />
            ) : (
              <div className="flex items-end gap-1.5">
                <div className="flex min-h-11 flex-1 items-end rounded-[22px] bg-muted">
                  <button onClick={() => setGifOpen(true)} aria-label={tr("Stickers")} className="flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"><Smile className="size-6" /></button>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, MAX))}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
                    rows={1}
                    placeholder={tr(isChannel ? "Broadcast" : "Message")}
                    className="max-h-32 min-h-11 flex-1 resize-none bg-transparent py-2.5 pr-1 text-[16px] outline-none"
                  />
                  <AttachButton onFile={(f) => send(undefined, f)} className="size-11" />
                </div>
                {text.trim() ? (
                  <button onClick={() => send()} disabled={sending} aria-label={tr("Send")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#34a4f1] text-white disabled:opacity-40">
                    {sending ? <Mirage className="size-4" /> : <ArrowUp className="size-5" strokeWidth={2.6} />}
                  </button>
                ) : <MicButton onClick={() => setRecording(true)} className="size-11" />}
              </div>
            )}
          </>
        )}
      </div>

      {/* Toucher un message : réactions, épingler, copier */}
      {picked && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setPicked(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-t-[22px] bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:rounded-[22px]">
            <div className="flex justify-around rounded-full bg-muted p-1.5">
              {RX.map(({ k, Icon, c }) => (
                <button key={k} onClick={() => react(picked, k)} aria-label={k} className={`flex size-11 items-center justify-center rounded-full transition-transform active:scale-90 ${picked.myReactions.includes(k) ? "bg-background" : ""}`}>
                  <Icon className={`size-6 ${c}`} fill="currentColor" />
                </button>
              ))}
            </div>
            <div className="mt-2">
              {chat?.canPost && <button onClick={() => { setReplyTo(quoteOf(picked)); setPicked(null); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><CornerUpLeft className="size-5" />{tr("Reply")}</button>}
              {isAdmin && (pinned?.id === picked.id
                ? <button onClick={() => pin(null)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><PinOff className="size-5" />{tr("Unpin")}</button>
                : <button onClick={() => pin(picked)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><Pin className="size-5" />{tr("Pin")}</button>)}
              {gifOf(picked.text) && <SaveStickerRow url={gifOf(picked.text)!} onDone={() => setPicked(null)} />}
              {!gifOf(picked.text) && !parseAudio(picked.text) && (
                <button onClick={() => { void navigator.clipboard?.writeText(picked.text); setPicked(null); toast.success(tr("Copied")); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted"><Copy className="size-5" />{tr("Copy")}</button>
              )}
              {chat?.role && (picked.mine || isAdmin) && <DeleteRow key={picked.id} onDelete={() => remove(picked)} />}
            </div>
          </div>
        </div>
      )}
      {gifOpen && <GifSheet giphy={gifsOn} onClose={() => setGifOpen(false)} onPick={(g) => { setGifOpen(false); void send(g); }} />}
    </div>
  );
}
