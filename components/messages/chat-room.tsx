"use client";

/**
 * Groupe ou chaîne de diffusion (comme Telegram), rafraîchi toutes les 5 s.
 * Groupe : tous les membres écrivent, le nom de chacun s'affiche au-dessus de ses messages.
 * Chaîne : seuls le créateur et les admins publient ; les abonnés lisent. Lien d'invitation à partager.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, Link2, LogOut, Megaphone, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { Mirage } from "@/components/shared/mirage";
import { GifIcon, GifSheet, type Gif } from "@/components/social/thread-replies";

type Msg = { id: string; sender: string; name: string | null; avatar: string | null; mine: boolean; text: string; at: string };
type Chat = { id: string; kind: "group" | "channel"; name: string; description: string | null; avatar_url: string | null; member_count: number; role: string | null; canPost: boolean };
const MAX = 2000;
const gifOf = (t: string) => (/^gif:(https:\/\/media\d*\.giphy\.com\/media\/\S+|\/stickers\/omero\/[a-z0-9-]+\.webp)$/.test(t) ? t.slice(4) : null);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Pastille avec l'initiale, couleur tirée du nom (comme les groupes Telegram sans photo) */
export function ChatAvatar({ name, kind, size = 40 }: { name: string; kind: "group" | "channel"; size?: number }) {
  const hues = [12, 28, 200, 260, 150, 330, 45];
  const h = hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return (
    <span style={{ width: size, height: size, background: `hsl(${h} 70% 48%)` }} className="relative flex shrink-0 items-center justify-center rounded-full text-white">
      <span style={{ fontSize: size * 0.42 }} className="font-extrabold">{(name.trim()[0] ?? "?").toUpperCase()}</span>
      <span className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full border-2 border-background bg-foreground text-background">
        {kind === "channel" ? <Megaphone className="size-2.5" /> : <Users className="size-2.5" />}
      </span>
    </span>
  );
}

export function ChatRoom({ id }: { id: string }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [chat, setChat] = useState<Chat | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [joining, setJoining] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifsOn, setGifsOn] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const count = useRef(0);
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
      setChat(j.chat); setMsgs(j.messages ?? []);
    }).catch(() => { if (!off) setMsgs((m) => m ?? []); });
    load();
    const t = setInterval(load, 5_000);
    return () => { off = true; clearInterval(t); };
  }, [id, isAuthenticated]);

  useEffect(() => {
    if (msgs && msgs.length !== count.current) { count.current = msgs.length; const l = list.current; if (l) l.scrollTop = l.scrollHeight; }
  }, [msgs]);

  async function act(body: object) {
    const r = await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error(tr(j?.error ?? "Something went wrong")); return null; }
    return j;
  }
  async function send(g?: Gif) {
    const t = text.trim();
    if ((!t && !g) || sending) return;
    setSending(true);
    const j = await act(g ? { action: "send", gif: g.url } : { action: "send", text: t });
    setSending(false);
    if (!j) return;
    if (!g) setText("");
    setMsgs((m) => [...(m ?? []), j.message]);
  }
  async function join() {
    setJoining(true);
    const j = await act({ action: "join" });
    setJoining(false);
    if (j) setChat((c) => c && { ...c, role: "member", canPost: c.kind === "group", member_count: j.members ?? c.member_count + 1 });
  }
  async function leave() {
    const j = await act({ action: "leave" });
    if (j) setChat((c) => c && { ...c, role: null, canPost: false, member_count: j.members ?? Math.max(0, c.member_count - 1) });
  }
  function invite() {
    void navigator.clipboard?.writeText(`${location.origin}/messages/c/${id}`);
    toast.success(tr("Invite link copied"));
  }

  if (!isAuthenticated) {
    return <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>;
  }
  if (missing) return <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("This group or channel does not exist.")}</p>;

  const isChannel = chat?.kind === "channel";
  return (
    <div
      style={vv ? ({ "--vvh": `${vv.h}px`, "--vvt": `${vv.top}px` } as React.CSSProperties) : undefined}
      className="fixed inset-x-0 top-[var(--vvt,0px)] z-[60] flex h-[var(--vvh,100dvh)] flex-col overflow-hidden bg-background md:relative md:inset-auto md:top-auto md:z-auto md:h-[calc(100dvh-6rem)] md:rounded-2xl md:border md:border-border"
    >
      <div aria-hidden className="chat-doodles pointer-events-none absolute inset-0" />

      {/* En-tête : nom, membres ou abonnés, lien d'invitation */}
      <div className="relative z-10 flex shrink-0 items-center gap-3 border-b border-border bg-background/90 px-3 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] backdrop-blur">
        <Link href="/messages" aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></Link>
        {chat ? (
          <>
            <ChatAvatar name={chat.name} kind={chat.kind} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-bold">{chat.name}</p>
              <p className="truncate text-[12.5px] text-muted-foreground">{tr(isChannel ? "{n} subscribers" : "{n} members", { n: chat.member_count })}</p>
            </div>
            <button onClick={invite} aria-label={tr("Copy invite link")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><Link2 className="size-5" /></button>
            {chat.role && chat.role !== "owner" && <button onClick={leave} aria-label={tr("Leave")} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><LogOut className="size-[18px]" /></button>}
          </>
        ) : <div className="flex-1" />}
      </div>

      <div ref={list} className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden overscroll-contain px-3">
        <div className="flex min-h-full flex-col justify-end space-y-2 py-4">
          {chat?.description && <p className="mx-auto mb-2 max-w-sm rounded-2xl bg-muted/80 px-4 py-2.5 text-center text-[13px] text-muted-foreground">{chat.description}</p>}
          {msgs === null ? (
            <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
          ) : chat?.kind === "group" && !chat.role ? (
            <p className="py-12 text-center text-sm text-muted-foreground">{tr("Join the group to read and write messages.")}</p>
          ) : msgs.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">{tr(isChannel ? "No posts yet." : "No messages yet. Say hello!")}</p>
          ) : msgs.map((m, i) => {
            const g = gifOf(m.text);
            const firstOfRun = i === 0 || msgs[i - 1].sender !== m.sender;
            // Chaîne : publications à gauche, comme Telegram ; groupe : les miennes à droite
            const right = !isChannel && m.mine;
            return (
              <div key={m.id} className={`flex items-end gap-2 ${right ? "justify-end" : "justify-start"}`}>
                {!right && !isChannel && (firstOfRun
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <Link href={`/profile/${m.sender}`}><img src={avatarOr(m.avatar)} alt="" className="size-8 shrink-0 rounded-full object-cover" /></Link>
                  : <span className="w-8 shrink-0" />)}
                <div className={`flex max-w-[82%] flex-col ${right ? "items-end" : "items-start"}`}>
                  {!right && !isChannel && firstOfRun && <Link href={`/profile/${m.sender}`} className="mb-0.5 px-1 text-[12.5px] font-bold text-[#34a4f1]">{m.name ?? shortAddress(m.sender)}</Link>}
                  {g ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g} alt="GIF" loading="lazy" onLoad={() => { const l = list.current; if (l && i === msgs.length - 1) l.scrollTop = l.scrollHeight; }} className="max-h-[220px] rounded-2xl object-contain" />
                  ) : (
                    <p className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[20px] px-3.5 py-2 text-[15px] ${right ? "rounded-br-md bg-foreground text-background" : isChannel ? "rounded-bl-md border border-border bg-card text-foreground" : "rounded-bl-md bg-muted text-foreground"}`}>
                      {m.text}
                      <span className={`ml-2 align-bottom text-[10.5px] ${right ? "text-background/60" : "text-muted-foreground"}`}>{hhmm(m.at)}</span>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bas : rejoindre, ou écrire (groupe), ou publier (admins d'une chaîne) */}
      <div className="relative z-10 shrink-0 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2">
        {!chat ? null : !chat.role ? (
          <button onClick={join} disabled={joining} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-50">
            {joining && <Mirage className="size-4" />}{tr(isChannel ? "Subscribe" : "Join the group")}
          </button>
        ) : !chat.canPost ? (
          <p className="rounded-2xl bg-muted px-4 py-3 text-center text-[13px] text-muted-foreground">{tr("Only admins can post in this channel")}</p>
        ) : (
          <div className="flex items-end gap-2 rounded-[26px] border border-border bg-card p-1.5">
            <button onClick={() => setGifOpen(true)} aria-label="GIF" className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><GifIcon /></button>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
              rows={1}
              placeholder={tr(isChannel ? "Broadcast" : "Message")}
              className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-[16px] outline-none"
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
