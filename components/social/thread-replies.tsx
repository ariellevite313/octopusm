"use client";

/**
 * Réponses d'un post façon Threads : liste avec fil vertical entre les réponses, « + » pour suivre,
 * barre de réponse collée en bas (image, GIF, agrandir), éditeur « Répondre » plein écran et choix de GIF (GIPHY).
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, BarChart2, Camera, ChevronRight, Hash, ImageIcon, Maximize2, MessageCircle, MoreHorizontal, Plus, Search, Send, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { firstLink, Linkified } from "@/components/shared/linkified";
import { LinkCard } from "@/components/social/link-card";
import { FlairAvatar, type Flair } from "@/components/profile/flair-avatar";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/social/posts";
import type { FeedPost } from "@/lib/social/posts";
import type { FeaturedToken } from "@/lib/social/featured-token";
import { OctoBadge } from "@/components/leaderboard/octo-tier-badge";
import { BurstHeart } from "@/components/motion/moments";
import { OmeroTipButton } from "@/components/social/tip-hub";
import { buildThreads } from "@/lib/social/reply-threads";
import { useContentTranslation } from "./translate-toggle";
import { TokenPill } from "./token-pill";
import { shortAgo } from "./post-card";
import { Mirage } from "@/components/shared/mirage";
import { OM_STICKERS } from "@/lib/stickers";
import { StickerMaker } from "./sticker-maker";

type Reply = {
  id: string; author: string; author_name: string | null; author_avatar: string | null; author_flair?: Flair | null; author_token?: FeaturedToken | null; author_octo?: number;
  body: string; created_at: string; parent_id?: string | null; parent_author?: string | null; parent_author_name?: string | null;
  like_count?: number; reply_count?: number; liked_by_me?: boolean; images?: string[]; following_author?: boolean; mine?: boolean;
  author_username?: string | null; warren_total?: number; warren_by_me?: boolean; view_count?: number;
};
type Target = { id: string | null; name: string; avatar: string | null; body: string; image: string | null; created_at: string };
export type Gif = { id: string; url: string; preview: string; w: number; h: number; sticker?: boolean };
const MAX_MEDIA = 2;

function Pic({ src, size }: { src: string | null; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumb(avatarOr(src), size)} alt="" style={{ width: size, height: size }} className="shrink-0 rounded-full bg-muted object-cover" />;
}

export function ThreadReplies({ post, onCount, onActivity }: { post: FeedPost; onCount: (n: number) => void; onActivity: () => void }) {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const [list, setList] = useState<Reply[] | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const postName = post.author_name ?? shortAddress(post.author);
  const rootTarget: Target = { id: null, name: postName, avatar: post.author_avatar, body: post.body, image: post.images[0] ?? null, created_at: post.created_at };
  const [target, setTarget] = useState<Target>(rootTarget);

  // Composition (partagée entre la barre du bas et l'éditeur plein écran)
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [gif, setGif] = useState<Gif | null>(null);
  const [sending, setSending] = useState(false);
  const [full, setFull] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifsOn, setGifsOn] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() =>
    fetch(`/api/posts/${post.id}/replies`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => {
        setList(j.replies ?? []); onCount((j.replies ?? []).length);
        // Les commentaires affichés comptent une vue (une seule par personne)
        const ids = ((j.replies ?? []) as Reply[]).slice(0, 50).map((r) => r.id);
        if (ids.length) fetch("/api/replies/view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => {});
      }).catch(() => setList([])),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [post.id]);
  useEffect(() => { void load(); }, [load, isAuthenticated]);
  // GIF disponibles seulement si le serveur a une clé GIPHY
  useEffect(() => { fetch("/api/gifs?q=").then((r) => r.json()).then((j) => setGifsOn(!!j.enabled)).catch(() => {}); }, []);
  // La bulle de réponse du post ouvre la barre du bas
  useEffect(() => {
    const on = () => { setTarget(rootTarget); setTimeout(() => inputRef.current?.focus(), 0); };
    window.addEventListener("thread-reply-focus", on);
    return () => window.removeEventListener("thread-reply-focus", on);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  // Ma photo à gauche de la barre de réponse, comme X
  const [myAvatar, setMyAvatar] = useState<string | null>(null);
  useEffect(() => {
    if (!walletAddress) { setMyAvatar(null); return; }
    fetch(`/api/users/card?wallet=${walletAddress}`).then((r) => (r.ok ? r.json() : null)).then((j) => setMyAvatar(j?.avatar ?? null)).catch(() => {});
  }, [walletAddress]);

  const needAuth = () => { if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return true; } return false; };
  const name = (r: Reply) => r.author_name ?? shortAddress(r.author);

  function replyTo(r: Reply) {
    if (needAuth()) return;
    setTarget({ id: r.id, name: name(r), avatar: r.author_avatar, body: r.body, image: r.images?.[0] ?? null, created_at: r.created_at });
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  async function toggleLike(r: Reply) {
    if (needAuth()) return;
    const was = !!r.liked_by_me;
    const patch = (liked: boolean, n: number) => setList((l) => l?.map((x) => (x.id === r.id ? { ...x, liked_by_me: liked, like_count: n } : x)) ?? l);
    patch(!was, Math.max(0, (r.like_count ?? 0) + (was ? -1 : 1)));
    const res = await fetch(`/api/posts/${post.id}/replies/${r.id}/like`, { method: "POST" }).catch(() => null);
    if (res?.ok) { const j = await res.json(); patch(j.liked, j.like_count); } else patch(was, r.like_count ?? 0);
  }

  async function follow(w: string) {
    if (needAuth()) return;
    setFollowed((m) => ({ ...m, [w]: true }));
    const r = await fetch("/api/follow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet: w }) }).catch(() => null);
    if (!r?.ok) setFollowed((m) => ({ ...m, [w]: false }));
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const next = [...files];
    for (const f of Array.from(e.target.files ?? [])) {
      if (!IMAGE_TYPES.includes(f.type)) { toast.error(tr("Images only (JPG, PNG, WEBP, GIF). No video.")); continue; }
      if (f.size > MAX_IMAGE_BYTES) { toast.error(tr("Image too large (max 5 MB)")); continue; }
      if (next.length + (gif ? 1 : 0) < MAX_MEDIA) next.push(f);
    }
    setFiles(next);
    e.target.value = "";
  }
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const u = files.map((f) => URL.createObjectURL(f));
    setPreviews(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [files]);

  const canSend = (text.trim().length > 0 || files.length > 0 || !!gif) && !sending;
  async function send() {
    if (needAuth() || !canSend) return;
    setSending(true);
    const fd = new FormData();
    fd.append("body", text.trim());
    if (target.id) fd.append("parent_id", target.id);
    files.forEach((f) => fd.append("images", f));
    if (gif) fd.append("gif", gif.url);
    const r = await fetch(`/api/posts/${post.id}/replies`, { method: "POST", body: fd }).catch(() => null);
    setSending(false);
    if (r?.ok) {
      if (target.id) {
        const th = buildThreads(list ?? []).find((t) => t.root.id === target.id || t.children.some((c) => c.id === target.id));
        if (th) setOpen((o) => new Set(o).add(th.root.id));
      }
      setText(""); setFiles([]); setGif(null); setFull(false); setTarget(rootTarget);
      void load();
    } else toast.error(tr((await r?.json().catch(() => ({})))?.error ?? "Something went wrong"));
  }

  const threads = list ? buildThreads(list) : null;

  const row = (r: Reply, line: boolean) => {
    const followDot = !r.mine && !r.following_author && !followed[r.author] && (
      <button onClick={() => follow(r.author)} aria-label={tr("Follow")}
        className="absolute -bottom-0.5 -right-0.5 flex size-[20px] items-center justify-center rounded-full border-2 border-background bg-foreground text-background">
        <Plus className="size-3" strokeWidth={3.2} />
      </button>
    );
    return (
      <div key={r.id} className="flex gap-3 px-4">
        <div className="flex w-10 shrink-0 flex-col items-center pt-3">
          <Link href={`/profile/${r.author}`} className="relative block"><FlairAvatar src={r.author_avatar} size={40} flair={r.author_flair} />{followDot}</Link>
          {/* Fil vertical qui relie la réponse à la suite */}
          {line && <span aria-hidden className="mt-1.5 w-[2px] flex-1 rounded-full bg-border" />}
        </div>
        <div className="min-w-0 flex-1 pb-2 pt-3">
          <div className="flex items-center gap-1.5">
            <Link href={`/profile/${r.author}`} className="flex min-w-0 items-center gap-1 text-[15px] font-semibold text-foreground hover:underline">
              <span className="truncate">{name(r)}</span>
              <OctoBadge totalOcto={r.author_octo ?? 0} size={14} wallet={r.author} />
            </Link>
            <TokenPill token={r.author_token} size={14} />
            {/* Comme X : @identifiant · temps */}
            <span className="min-w-0 truncate text-[15px] text-muted-foreground">@{r.author_username ?? shortAddress(r.author)}</span>
            <span className="shrink-0 text-[15px] text-muted-foreground">· {shortAgo(r.created_at, tr)}</span>
            <span className="ml-auto" />
            <ReplyMenu postId={post.id} reply={r} onRemoved={() => void load()} />
          </div>
          {r.parent_author && r.parent_id && list?.find((x) => x.id === r.parent_id)?.parent_id && (
            <p className="text-[13px] text-muted-foreground">{tr("Replying to")} <Link href={`/profile/${r.parent_author}`} className="text-primary hover:underline">@{r.parent_author_name ?? shortAddress(r.parent_author)}</Link></p>
          )}
          <ReplyText id={r.id} body={r.body} />
          {(r.images?.length ?? 0) > 0 && (
            <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {r.images!.map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt="" loading="lazy" className="max-h-[300px] w-auto max-w-full shrink-0 rounded-2xl border border-border/50 bg-muted" />
              ))}
            </div>
          )}
          {/* Actions réparties sur la ligne, comme X : répondre, j'aime, tip $WARREN, partager */}
          <div className="mt-2 flex max-w-[360px] items-center justify-between text-muted-foreground">
            <button onClick={() => replyTo(r)} aria-label={tr("Reply")} className="flex items-center gap-1.5 hover:text-foreground">
              <MessageCircle className="size-[18px] -scale-x-100" strokeWidth={1.7} />
              <span className="num min-w-[1ch] text-[13px]">{(r.reply_count ?? 0) > 0 ? r.reply_count : ""}</span>
            </button>
            <span className="flex items-center gap-1.5">
              <button onClick={() => toggleLike(r)} aria-label={tr("Like")} aria-pressed={!!r.liked_by_me} className="flex items-center">
                <BurstHeart liked={!!r.liked_by_me} size={18} className={r.liked_by_me ? "text-foreground" : "text-muted-foreground"} />
              </button>
              <span className="num min-w-[1ch] text-[13px]">{(r.like_count ?? 0) > 0 ? r.like_count : ""}</span>
            </span>
            <span className="flex min-w-[18px] items-center"><OmeroTipButton to={r.author} name={name(r)} postId={post.id} replyId={r.id} size={18} total={r.warren_total ?? 0} tippedByMe={!!r.warren_by_me} /></span>
            <span className="flex items-center gap-1.5" title={tr("Views")}>
              <BarChart2 className="size-[17px]" strokeWidth={1.8} />
              <span className="num min-w-[1ch] text-[13px]">{(r.view_count ?? 0) > 0 ? r.view_count : ""}</span>
            </span>
            <button onClick={() => { void navigator.clipboard?.writeText(`${location.origin}/post/${post.id}`); toast.success(tr("Link copied")); }} aria-label={tr("Share")} className="hover:text-foreground">
              <Send className="size-[17px]" strokeWidth={1.7} />            </button>
          </div>
        </div>
      </div>
    );
  };

  const placeholder = target.id ? tr("Reply to {name}", { name: target.name }) : tr("Post your reply");

  return (
    <div>
      <div className="flex items-center justify-between border-y border-border px-4 py-3.5">
        <span className="text-[17px] font-semibold">{tr("Replies")}</span>
        <button onClick={onActivity} className="flex items-center gap-0.5 text-[15px] text-muted-foreground hover:text-foreground">
          {tr("See activity")}<ChevronRight className="size-4" />
        </button>
      </div>

      {list === null && <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>}
      {list?.length === 0 && <p className="px-6 py-10 text-center text-[15px] text-muted-foreground">{tr("No replies yet. Be the first.")}</p>}
      {threads?.map(({ root, children }) => {
        const shown = open.has(root.id);
        return (
          <div key={root.id} className="border-b border-border pb-1">
            {row(root, children.length > 0)}
            {children.length > 0 && !shown && (
              // « Afficher les réponses » : petites photos des auteurs au bout du fil
              <button onClick={() => setOpen((o) => new Set(o).add(root.id))} className="flex w-full items-center gap-3 px-4 pb-3 pt-1 text-left">
                <span className="flex w-10 shrink-0 justify-center">
                  {children.slice(0, 2).map((c, i) => <span key={c.id} className={i ? "-ml-2" : ""}><Pic src={c.author_avatar} size={20} /></span>)}
                </span>
                <span className="text-[15px] text-muted-foreground">{tr("Show replies")}</span>
              </button>
            )}
            {shown && children.map((c, i) => row(c, i < children.length - 1))}
          </div>
        );
      })}

      {/* Barre de réponse collée en bas, comme Threads */}
      <div aria-hidden className="h-24" />
      <div className="chrome-above-nav fixed inset-x-0 bottom-24 z-20 mx-auto max-w-xl bg-background px-3 pb-3 pt-2 md:bottom-0">
        <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(",")} multiple className="hidden" onChange={pick} />
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
        {(previews.length > 0 || gif) && !full && (
          <div className="mb-2 flex gap-2 px-1">
            <MediaPreviews previews={previews} gif={gif} onRemove={(i) => setFiles((l) => l.filter((_, j) => j !== i))} onRemoveGif={() => setGif(null)} small />
          </div>
        )}
        <div className="flex items-center gap-2.5">
        {walletAddress && <Pic src={myAvatar} size={36} />}
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card py-1.5 pl-4 pr-1.5">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 1000))}
            onFocus={() => { if (!isAuthenticated) { inputRef.current?.blur(); needAuth(); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } else if (e.key === "Escape") setTarget(rootTarget); }}
            placeholder={placeholder}
            className="h-10 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground"
          />
          {!text && (
            <>
              <button onClick={() => !needAuth() && fileRef.current?.click()} aria-label={tr("Add image")} className="flex size-10 items-center justify-center text-foreground"><ImageIcon className="size-[22px]" strokeWidth={1.7} /></button>
              {<button onClick={() => !needAuth() && setGifOpen(true)} aria-label="GIF" className="flex size-10 items-center justify-center text-foreground"><GifIcon /></button>}
            </>
          )}
          <button onClick={() => !needAuth() && setFull(true)} aria-label={tr("Expand")} className="flex size-10 items-center justify-center text-foreground"><Maximize2 className="size-[20px] -scale-x-100" strokeWidth={1.7} /></button>
          {(text || files.length > 0 || gif) && (
            <button onClick={send} disabled={!canSend} aria-label={tr("Send")} className="flex size-10 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40">
              {sending ? <Mirage className="size-4" /> : <ArrowUp className="size-5" strokeWidth={2.6} />}
            </button>
          )}
        </div>
        </div>
      </div>

      {full && (
        <ReplyComposer
          target={target} text={text} setText={setText} previews={previews} gif={gif} sending={sending} canSend={canSend} gifsOn={gifsOn}
          onImage={() => fileRef.current?.click()} onCamera={() => camRef.current?.click()} onGif={() => setGifOpen(true)}
          onRemove={(i) => setFiles((l) => l.filter((_, j) => j !== i))} onRemoveGif={() => setGif(null)}
          onClose={() => setFull(false)} onSend={send} me={walletAddress}
        />
      )}
      {gifOpen && <GifSheet giphy={gifsOn} onClose={() => setGifOpen(false)} onPick={(g) => { setGif(g); setFiles((l) => l.slice(0, MAX_MEDIA - 1)); setGifOpen(false); }} />}
    </div>
  );
}

export function GifIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
      <path d="M14 21H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7z" /><path d="M14 21v-3a4 4 0 0 1 4-4h3" />
      <text x="5.6" y="12.6" fontSize="6.4" fontWeight="800" fill="currentColor" stroke="none" fontFamily="inherit">GIF</text>
    </svg>
  );
}

function MediaPreviews({ previews, gif, onRemove, onRemoveGif, small = false }: { previews: string[]; gif: Gif | null; onRemove: (i: number) => void; onRemoveGif: () => void; small?: boolean }) {
  const cls = small ? "h-20 w-auto" : "h-56 w-auto";
  const x = (fn: () => void) => (
    <button onClick={fn} aria-label="Remove" className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-black/70 text-white"><X className="size-3.5" /></button>
  );
  return (
    <>
      {previews.map((u, i) => (
        <div key={u} className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt="" className={`${cls} max-w-[70vw] rounded-2xl object-cover`} />{x(() => onRemove(i))}
        </div>
      ))}
      {gif && (
        <div className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={gif.url} alt="" className={`${cls} max-w-[70vw] rounded-2xl object-cover`} />{x(onRemoveGif)}
        </div>
      )}
    </>
  );
}

/** Éditeur « Répondre » plein écran : le message visé en haut relié par un fil, puis ma réponse. */
function ReplyComposer({ target, text, setText, previews, gif, sending, canSend, gifsOn: _gifsOn, onImage, onCamera, onGif, onRemove, onRemoveGif, onClose, onSend, me }: {
  target: Target; text: string; setText: (v: string) => void; previews: string[]; gif: Gif | null; sending: boolean; canSend: boolean; gifsOn: boolean;
  onImage: () => void; onCamera: () => void; onGif: () => void; onRemove: (i: number) => void; onRemoveGif: () => void;
  onClose: () => void; onSend: () => void; me: string | null;
}) {
  const { tr } = useT();
  const [mine, setMine] = useState<{ name: string | null; avatar: string | null } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (me) fetch(`/api/users/card?wallet=${me}`).then((r) => (r.ok ? r.json() : null)).then((j) => j && setMine({ name: j.name, avatar: j.avatar })).catch(() => {});
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setTimeout(() => area.current?.focus(), 50);
    return () => { document.body.style.overflow = prev; };
  }, [me]);
  const icon = "flex size-9 items-center justify-center text-muted-foreground hover:text-foreground";
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-background">
      <div className="flex items-center gap-4 border-b border-border px-4 py-3.5">
        <button onClick={onClose} aria-label={tr("Close")} className="flex size-9 items-center justify-center"><X className="size-6" /></button>
        <h2 className="text-[20px] font-bold">{tr("Reply")}</h2>
      </div>
      <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-4 pt-4">
        {/* Le message auquel je réponds, relié à ma réponse par le fil */}
        <div className="flex gap-3">
          <div className="flex w-10 shrink-0 flex-col items-center"><Pic src={target.avatar} size={40} /><span aria-hidden className="mt-1.5 w-[2px] flex-1 rounded-full bg-border" /></div>
          <div className="min-w-0 flex-1 pb-4">
            <p className="text-[15px] font-semibold">{target.name} <span className="font-normal text-muted-foreground">{shortAgo(target.created_at, tr)}</span></p>
            {target.body && <p className="line-clamp-4 whitespace-pre-wrap break-words text-[15px]">{target.body}</p>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {target.image && <img src={target.image} alt="" className="mt-2 max-h-[220px] w-auto max-w-full rounded-2xl border border-border/50 object-cover" />}
          </div>
        </div>
        <div className="flex gap-3">
          <div className="w-10 shrink-0"><Pic src={mine?.avatar ?? null} size={40} /></div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">{mine?.name ?? (me ? shortAddress(me) : "")}</p>
            <textarea ref={area} value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} rows={2}
              placeholder={`${tr("Reply to {name}", { name: target.name })}...`}
              className="w-full resize-none bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
            {(previews.length > 0 || gif) && <div className="mb-2 flex gap-2 overflow-x-auto"><MediaPreviews previews={previews} gif={gif} onRemove={onRemove} onRemoveGif={onRemoveGif} /></div>}
            <div className="-ml-2 flex items-center gap-1.5">
              <button onClick={onImage} aria-label={tr("Add image")} className={icon}><ImageIcon className="size-[21px]" strokeWidth={1.7} /></button>
              <button onClick={onCamera} aria-label={tr("Camera")} className={icon}><Camera className="size-[21px]" strokeWidth={1.7} /></button>
              {<button onClick={onGif} aria-label="GIF" className={icon}><GifIcon /></button>}
              <button onClick={() => { setText(`${text}${text && !text.endsWith(" ") ? " " : ""}#`); area.current?.focus(); }} aria-label={tr("Hashtag")} className={icon}><Hash className="size-[21px]" strokeWidth={1.7} /></button>
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-xl items-center gap-3 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <span className="flex-1 text-[15px] text-muted-foreground">{tr("Anyone can reply and quote")}</span>
        <button onClick={onSend} disabled={!canSend} className="flex h-11 items-center gap-2 rounded-full bg-foreground px-6 text-[16px] font-semibold text-background disabled:bg-muted disabled:text-muted-foreground">
          {sending && <Mirage className="size-4" />}{tr("Publish")}
        </button>
      </div>
    </div>
  );
}

/** Choix d'un GIF ou d'un sticker (comme Telegram) : feuille du bas avec deux onglets et la recherche GIPHY. */
export function GifSheet({ onClose, onPick, giphy = true }: { onClose: () => void; onPick: (g: Gif) => void; giphy?: boolean }) {
  const { tr } = useT();
  const [q, setQ] = useState("");
  // Lot OM (stickers Omero, sans service extérieur), puis GIF et stickers GIPHY si la clé est là
  const [kind, setKind] = useState<"omero" | "gifs" | "stickers">("omero");
  const [gifs, setGifs] = useState<Gif[] | null>(null);
  // Mes stickers (créés) et mes favoris (enregistrés depuis un message ou un post)
  const { isAuthenticated } = useAuth();
  const [mine, setMine] = useState<{ id: string; url: string }[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [maker, setMaker] = useState(false);
  const [manage, setManage] = useState(false);
  const loadMine = useCallback(() => {
    if (!isAuthenticated) return;
    fetch("/api/stickers", { cache: "no-store" }).then((r) => r.json()).then((j) => { setMine(j.stickers ?? []); setSaved(j.saved ?? []); }).catch(() => {});
  }, [isAuthenticated]);
  useEffect(() => { loadMine(); }, [loadMine]);
  const asGif = (url: string, id = url): Gif => ({ id, url, preview: url, w: 512, h: 512, sticker: true });
  async function removeMine(id: string) {
    setMine((l) => l.filter((x) => x.id !== id));
    await fetch(`/api/stickers/${id}`, { method: "DELETE" }).catch(() => {});
  }
  async function removeSaved(url: string) {
    setSaved((l) => l.filter((x) => x !== url));
    await fetch(`/api/stickers/save?url=${encodeURIComponent(url)}`, { method: "DELETE" }).catch(() => {});
  }
  useEffect(() => {
    let off = false;
    if (kind === "omero") {
      const k = q.trim().toLowerCase();
      setGifs(OM_STICKERS.filter((x) => !k || x.tags.includes(k) || x.id.includes(k)).map((x) => ({ id: x.id, url: x.url, preview: x.url, w: 512, h: 512, sticker: true })));
      return;
    }
    setGifs(null);
    const t = setTimeout(() => {
      fetch(`/api/gifs?kind=${kind}&q=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((j) => { if (!off) setGifs(j.gifs ?? []); }).catch(() => { if (!off) setGifs([]); });
    }, 300);
    return () => { off = true; clearTimeout(t); };
  }, [q, kind]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end bg-black/50" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="mx-auto flex h-[80vh] w-full max-w-xl flex-col rounded-t-[24px] bg-card">
        <span aria-hidden className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-muted-foreground/40" />
        <div className="mx-3 mt-3 flex rounded-full bg-muted p-1">
          {(giphy ? (["omero", "gifs", "stickers"] as const) : (["omero"] as const)).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`h-9 flex-1 rounded-full text-[13px] font-bold ${kind === k ? "bg-foreground text-background" : "text-muted-foreground"}`}>
              {k === "omero" ? "Omero" : k === "gifs" ? "GIF" : tr("Stickers")}
            </button>
          ))}
        </div>
        <div className="m-3 flex items-center gap-2 rounded-xl bg-muted px-3">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === "omero" ? tr("Search") : tr("Search GIPHY")} className="h-10 flex-1 bg-transparent text-[16px] outline-none" />
        </div>
        {!q.trim() && <p className="px-4 pb-2 text-[13px] font-semibold text-muted-foreground">{tr("Trending")}</p>}
        <div className="flex-1 overflow-y-auto px-1 pb-4">
          {gifs === null ? <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div> : gifs.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{tr("No results")}</p>
          ) : kind === "omero" ? (
            <>
            {/* Favoris et mes stickers, comme WhatsApp (pas pendant une recherche) */}
            {!q.trim() && isAuthenticated && (
              <div className="mb-3 space-y-3 px-2">
                {saved.length > 0 && (
                  <div>
                    <p className="mb-1.5 px-1 text-[13px] font-semibold text-muted-foreground">{tr("Favorites")}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                      {saved.map((u) => (
                        <div key={u} className="relative">
                          <button onClick={() => (manage ? void removeSaved(u) : onPick(asGif(u)))} className="aspect-square w-full overflow-hidden rounded-2xl transition-transform active:scale-95">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={u} alt="" loading="lazy" className="size-full object-contain" />
                          </button>
                          {manage && <span className="pointer-events-none absolute -right-1 -top-1 flex size-6 items-center justify-center rounded-full bg-foreground text-background"><X className="size-3.5" /></span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <p className="text-[13px] font-semibold text-muted-foreground">{tr("My stickers")}</p>
                    {(mine.length > 0 || saved.length > 0) && <button onClick={() => setManage((m) => !m)} className="text-[13px] font-bold">{tr(manage ? "Done" : "Manage")}</button>}
                  </div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                    <button onClick={() => setMaker(true)} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl bg-muted text-[11px] font-bold leading-tight active:scale-95">
                      <Plus className="size-6" />{tr("Create a sticker")}
                    </button>
                    {mine.map((m) => (
                      <div key={m.id} className="relative">
                        <button onClick={() => (manage ? void removeMine(m.id) : onPick(asGif(m.url, m.id)))} className="aspect-square w-full overflow-hidden rounded-2xl transition-transform active:scale-95">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={m.url} alt="" loading="lazy" className="size-full object-contain" />
                        </button>
                        {manage && <span className="pointer-events-none absolute -right-1 -top-1 flex size-6 items-center justify-center rounded-full bg-foreground text-background"><X className="size-3.5" /></span>}
                      </div>
                    ))}
                  </div>
                </div>
                <p className="px-1 text-[13px] font-semibold text-muted-foreground">Omero</p>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2 px-2 sm:grid-cols-4">
              {gifs.map((g) => (
                <button key={g.id} onClick={() => onPick(g)} className="aspect-square overflow-hidden rounded-2xl bg-muted transition-transform active:scale-95">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.preview} alt={g.id} loading="lazy" className="size-full object-cover" />
                </button>
              ))}
            </div>
            </>
          ) : kind === "stickers" ? (
            <div className="grid grid-cols-4 gap-2 px-2">
              {gifs.map((g) => (
                <button key={g.id} onClick={() => onPick(g)} className="aspect-square rounded-xl p-1 hover:bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.preview} alt="" loading="lazy" className="size-full object-contain" />
                </button>
              ))}
            </div>
          ) : (
            <div className="columns-2 gap-1 sm:columns-3">
              {gifs.map((g) => (
                <button key={g.id} onClick={() => onPick(g)} className="mb-1 block w-full overflow-hidden rounded-lg bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.preview} alt="" loading="lazy" style={{ aspectRatio: `${g.w} / ${g.h}` }} className="block w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="pb-[max(8px,env(safe-area-inset-bottom))] text-center text-[11px] text-muted-foreground">{kind === "omero" ? "OMdotfun" : "Powered by GIPHY"}</p>
        {maker && <StickerMaker onClose={() => setMaker(false)} onCreated={(st) => { setMaker(false); setMine((l) => [{ id: st.id, url: st.url }, ...l]); }} />}
      </div>
    </div>
  );
}

function ReplyMenu({ postId, reply, onRemoved }: { postId: string; reply: Reply; onRemoved: () => void }) {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  if (!reply.mine) return null;
  async function remove() {
    setOpen(false);
    const r = await fetch(`/api/posts/${postId}/replies/${reply.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) onRemoved(); else toast.error(tr("Something went wrong"));
  }
  return (
    <div className="relative shrink-0">
      <button onClick={() => setOpen((v) => !v)} aria-label={tr("More")} className="-mr-1.5 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-5" /></button>
      {open && (
        <div onMouseLeave={() => setOpen(false)} className="absolute right-0 top-9 z-20 w-44 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
          <button onClick={remove} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-down hover:bg-muted">{tr("Delete")}</button>
        </div>
      )}
    </div>
  );
}

/** Texte d'une réponse, avec le bouton Traduire. */
function ReplyText({ id, body }: { id: string; body: string }) {
  const translation = useContentTranslation("reply", id);
  if (!body) return null;
  return (
    <>
      <p className="whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground"><Linkified text={translation.text ?? body} /></p>
      {translation.button}
      {firstLink(body) && <LinkCard url={firstLink(body)!} variant="bubble" />}
    </>
  );
}
