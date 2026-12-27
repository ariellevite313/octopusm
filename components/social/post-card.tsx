"use client";

import { thumb } from "@/lib/thumb";
import { MediaViewer } from "./media-viewer";
import { BurstHeart } from "@/components/motion/moments";
import { avatarOr } from "@/lib/default-avatar";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart2, Bookmark, Download, EyeOff, Flag, MessageCircle, MoreHorizontal, Plus, Send, Trash2, Repeat2, Quote, Pin, Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ComposeModal } from "./compose-modal";
import { QuotedCard } from "./quoted-card";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import type { FeedPost } from "@/lib/social/posts";
import { TokenCardView } from "./token-card";
import { SharedTokenCard, sharedTokenOf } from "./shared-token-card";
import { OctoBadge } from "@/components/leaderboard/octo-tier-badge";
import { TokenPill } from "./token-pill";
import { MarketCard } from "./market-card";
import { LivePrice, TickerPills } from "./live-price";
import { cashtagsOf } from "@/lib/social/live-price";
import { MARKET_URL_RE, X_STATUS_RE, extractXStatus } from "@/lib/social/rich";
import { XCard } from "./x-card";
import { LinkCard } from "./link-card";
import { SafeLink } from "@/components/shared/safe-link";
import { useContentTranslation } from "./translate-toggle";
import { ShareSheet, POST_PERKS } from "@/components/shared/share-sheet";
import { OmeroHeadIcon } from "@/components/shared/omero-head-icon";
import { OmeroTipButton, TipHub, WarrenSum } from "./tip-hub";
import { SupportersSheet } from "./supporters-sheet";
import { FrameWrap } from "@/components/profile/profile-flair";
import { FlairAvatar } from "@/components/profile/flair-avatar";
import { ProfileAnim } from "@/components/profile/profile-anim";
import { TradeBorderWrap } from "@/components/profile/trade-border";
import { borderOf } from "@/lib/trade-borders";
import { animOf } from "@/lib/profile-anims";
import { compactCount } from "@/lib/social/tips";
import { ArticleCard } from "./article-card";
import { BagCard } from "./chill";
import { ProfileHoverCard } from "./profile-hover-card";

/** Temps court façon Threads : « 25 min », « 16 h », « 2 j » (selon la langue). */
export function shortAgo(iso: string, tr: (s: string, v?: Record<string, string | number>) => string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return tr("now");
  if (s < 3600) return tr("{n}min", { n: Math.floor(s / 60) });
  if (s < 86400) return tr("{n}h", { n: Math.floor(s / 3600) });
  if (s < 7 * 86400) return tr("{n}d", { n: Math.floor(s / 86400) });
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function ago(iso: string, tr: (s: string, v?: Record<string, string | number>) => string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return tr("just now");
  if (s < 3600) return tr("{n}m ago", { n: Math.floor(s / 60) });
  if (s < 86400) return tr("{n}h ago", { n: Math.floor(s / 3600) });
  return tr("{n}d ago", { n: Math.floor(s / 86400) });
}

function Avatar({ src, name, size = 44, ring = false }: { src: string | null; name: string; size?: number; ring?: boolean }) {
  void name;
  // Sans photo : chien bleu par défaut
  // eslint-disable-next-line @next/next/no-img-element
  const inner = <img src={thumb(avatarOr(src), size)} alt="" loading="lazy" decoding="async" className="size-full rounded-full object-cover" />;
  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-full ${ring ? "bg-gradient-to-br from-violet-500 to-orange-500 p-[2.5px]" : ""}`}
    >
      <div className={`size-full rounded-full ${ring ? "border-2 border-background" : ""}`}>{inner}</div>
    </div>
  );
}

/** Texte : 4 lignes puis « more ». Les $TICKER sont en couleur. */
const TOKEN_SPLIT = /(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]|\$[A-Za-z][A-Za-z0-9]{1,15}|#[\p{L}\p{N}_]{2,30}|@[A-Za-z0-9_]{2,30})/gu;

function PostText({ postId, body: original, mentions, hideUrl }: { postId: string; body: string; mentions: Record<string, string>; hideUrl: boolean }) {
  const { tr } = useT();
  const translation = useContentTranslation("post", postId);
  const body = translation.text ?? original;
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);
  // Le lien du marché partagé est remplacé par sa carte
  const xs = extractXStatus(body);
  let text = hideUrl ? body.replace(MARKET_URL_RE, "").replace(/\n{3,}/g, "\n\n").trim() : body;
  // Lien du token choisi avec $ : la carte du token le remplace
  text = text.replace(/https?:\/\/(?:www\.)?omdot\.fun\/share\/token\/[1-9A-HJ-NP-Za-km-z0-9x]{32,44}(?:\?chain=[a-z]+)?/gi, "").replace(/\n{3,}/g, "\n\n").trim();
  // Le lien d'un post X est remplacé par sa carte
  if (xs) text = text.replace(new RegExp(X_STATUS_RE.source, "gi"), "").replace(/\n{3,}/g, "\n\n").trim();
  useEffect(() => {
    const el = ref.current;
    if (el && !open) setClamped(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  if (!text && !xs) return null;
  const parts = text.split(TOKEN_SPLIT);
  const previewUrl = parts.find((x) => /^https?:\/\//.test(x) && !/^https?:\/\/([a-z0-9-]+\.)*(omdot\.fun|giphy\.com)\b/i.test(x)) ?? null;
  return (
    <div className="px-1">
      {text && <>
      <div ref={ref} className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground ${open ? "" : "line-clamp-4"}`}>
        {parts.map((p, i) => {
          if (/^https?:\/\//.test(p)) return <SafeLink key={i} href={p} className="font-semibold text-primary hover:underline">{p.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)}{p.replace(/^https?:\/\/(www\.)?/, "").length > 40 ? "..." : ""}</SafeLink>;
          if (p.startsWith("$") && p.length > 2) return <Link key={i} href={`/?cashtag=${encodeURIComponent(p.slice(1).toUpperCase())}`} onClick={(e) => e.stopPropagation()} className="font-bold text-primary hover:underline">{p}</Link>;
          if (p.startsWith("#") && p.length > 2) return <Link key={i} href={`/?tag=${encodeURIComponent(p.slice(1).toLowerCase())}`} className="font-semibold text-primary hover:underline">{p}</Link>;
          if (p.startsWith("@") && p.length > 2) {
            const w = mentions[p.slice(1).toLowerCase()];
            return w ? <Link key={i} href={`/profile/${w}`} className="font-semibold text-primary hover:underline">{p}</Link> : p;
          }
          return p;
        })}
      </div>
      {clamped && !open && (
        <button onClick={() => setOpen(true)} className="mt-0.5 text-sm font-semibold text-muted-foreground hover:text-foreground">{tr("more")}</button>
      )}
      <div>{translation.button}</div>
      </>}
      {xs && <div className="mt-2"><XCard handle={xs.handle} id={xs.id} url={xs.url} /></div>}
      {/* Lien collé (hors marché OM et post X) : aperçu avec image et titre, comme sur X */}
      {!xs && previewUrl && <LinkCard url={previewUrl} />}
    </div>
  );
}

/**
 * Images comme sur X.
 * - Une seule : toute la largeur de la colonne, à ses proportions ; une image très haute est recadrée en 3:4.
 * - Plusieurs : une rangée qui défile, même hauteur pour toutes (240 px, 300 px sur grand écran), coins arrondis,
 *   qui part de la colonne du texte et déborde jusqu'au bord de l'écran.
 */
function Media({ post, full = false, onOpen }: { post: FeedPost; full?: boolean; onOpen?: (i: number) => void }) {
  const open = (i: number) => (e: React.MouseEvent) => { e.stopPropagation(); onOpen?.(i); };
  if (post.images.length > 1) return (
    // Défilement comme X : glisse image par image, sans emporter le fil ni changer d'onglet
    <div className={`flex snap-x snap-mandatory gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${full ? "-mx-4 scroll-px-4 px-4" : "-mr-4 pr-4"}`} data-hscroll onClick={(e) => e.stopPropagation()}>
      {post.images.map((u, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        // Chaque image prend presque toute la largeur (on voit le bord de la suivante) ; une image cassée disparaît
        <img key={u} src={u} alt="" loading="lazy" decoding="async" draggable={false} onClick={open(i)}
          onError={(e) => { e.currentTarget.style.display = "none"; }}
          className="aspect-[4/3] w-[88%] shrink-0 snap-start cursor-zoom-in rounded-2xl border border-border/60 bg-muted object-cover" />
      ))}
    </div>
  );
  return <SingleImage src={post.images[0]} onClick={open(0)} />;
}

function SingleImage({ src, onClick }: { src: string; onClick: (e: React.MouseEvent) => void }) {
  // Proportions lues au chargement ; avant, une place 16:9 évite que le fil saute
  const [ratio, setRatio] = useState<number | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  // Image déjà en cache : chargée avant que React écoute onLoad
  useEffect(() => { const i = ref.current; if (i?.complete && i.naturalWidth) setRatio(i.naturalWidth / i.naturalHeight); }, [src]);
  const shown = ratio == null ? 16 / 9 : Math.max(ratio, 3 / 4);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref} src={src} alt="" loading="lazy" decoding="async" onClick={onClick}
      onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setRatio(i.naturalWidth / i.naturalHeight); }}
      style={{ aspectRatio: String(shown) }}
      className="block w-full cursor-zoom-in rounded-2xl border border-border/60 bg-muted object-cover"
    />
  );
}

/**
 * `bar` : seulement la barre d'actions, fixée en bas (page d'un article) ; `onComments` y remplace l'ouverture
 * des réponses sous la carte.
 */
export function PostCard({ post: initial, onRemoved, bar = false, onComments, hideCommunity = false, detail = false }: { post: FeedPost; onRemoved?: (id: string) => void; bar?: boolean; onComments?: () => void; hideCommunity?: boolean; detail?: boolean }) {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated, walletAddress } = useAuth();
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [repostMenu, setRepostMenu] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [tipping, setTipping] = useState(false);
  const [supporters, setSupporters] = useState<"tips" | "likes" | null>(null);
  const root = useRef<HTMLElement>(null);
  const viewed = useRef(false);

  const name = post.author_name ?? shortAddress(post.author);
  // Visionneuse plein écran des images (index de l'image ouverte)
  const [viewer, setViewer] = useState<number | null>(null);
  // Crypto mentionnée ($BTC…) qui n'est pas un token OMdotfun : prix en temps réel
  // 1 crypto : carte avec graphique ; 2 ou plus : pastilles compactes
  const cashtags = cashtagsOf(post.body, 15);
  const shared = sharedTokenOf(post.body);

  // Une vue est comptée quand la publication est réellement affichée à l'écran
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => {
      if (es[0].isIntersecting && !viewed.current) {
        viewed.current = true;
        fetch(`/api/posts/${post.id}/view`, { method: "POST" })
          .then((r) => r.json())
          .then((j) => j.view_count != null && setPost((p) => ({ ...p, view_count: j.view_count })))
          .catch(() => {});
        // La réponse montrée sous le post est vue en même temps
        if (post.top_reply) fetch("/api/replies/view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [post.top_reply.id] }) }).catch(() => {});
        io.disconnect();
      }
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  function needAuth() {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return true; }
    return false;
  }

  function openTip() {
    if (needAuth()) return;
    if (post.mine) { toast.error(tr("You can't tip your own post")); return; }
    setTipping(true);
  }

  // J'aime sur la réponse montrée sous le post
  async function likeTopReply() {
    const r = post.top_reply;
    if (!r || needAuth()) return;
    const was = !!r.liked_by_me;
    const patch = (liked: boolean, n: number) => setPost((p) => (p.top_reply ? { ...p, top_reply: { ...p.top_reply, liked_by_me: liked, like_count: n } } : p));
    patch(!was, Math.max(0, r.like_count + (was ? -1 : 1)));
    const res = await fetch(`/api/posts/${post.id}/replies/${r.id}/like`, { method: "POST" }).catch(() => null);
    if (res?.ok) { const j = await res.json(); patch(j.liked, j.like_count); } else patch(was, r.like_count);
  }

  async function like() {
    if (needAuth()) return;
    setPost((p) => ({ ...p, liked_by_me: !p.liked_by_me, like_count: p.like_count + (p.liked_by_me ? -1 : 1) }));
    const r = await fetch(`/api/posts/${post.id}/like`, { method: "POST" });
    if (r.ok) { const j = await r.json(); setPost((p) => ({ ...p, liked_by_me: j.liked, like_count: j.like_count })); }
  }

  // Signet : enregistrer le post pour le relire plus tard (comme sur X)
  async function bookmark() {
    if (needAuth()) return;
    const on = !post.bookmarked_by_me;
    setPost((p) => ({ ...p, bookmarked_by_me: on }));
    const r = await fetch(`/api/posts/${post.id}/bookmark`, { method: "POST" }).catch(() => null);
    if (!r?.ok) { setPost((p) => ({ ...p, bookmarked_by_me: !on })); toast.error(tr("Could not save right now")); return; }
    if (on) toast.success(tr("Post added to your bookmarks"), { action: { label: tr("View"), onClick: () => router.push("/bookmarks") } });
    else toast(tr("Removed from your bookmarks"));
  }

  async function follow() {
    if (needAuth()) return;
    const r = await fetch("/api/follow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet: post.author }) });
    if (r.ok) { const j = await r.json(); setPost((p) => ({ ...p, following_author: j.is_following })); }
    else toast.error(tr("Something went wrong"));
  }

  function share() { setSharing(true); }

  async function repost() {
    setRepostMenu(false);
    if (needAuth()) return;
    const was = post.reposted_by_me;
    setPost((p) => ({ ...p, reposted_by_me: !was, repost_count: Math.max(0, p.repost_count + (was ? -1 : 1)) }));
    const r = await fetch(`/api/posts/${post.id}/repost`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      setPost((p) => ({ ...p, reposted_by_me: j.reposted, repost_count: j.repost_count }));
      if (j.reposted) toast.success(tr("Reposted"));
    } else {
      setPost((p) => ({ ...p, reposted_by_me: was, repost_count: Math.max(0, p.repost_count + (was ? 1 : -1)) }));
      toast.error(tr(j.error ?? "Something went wrong"));
    }
  }

  function quote() {
    setRepostMenu(false);
    if (needAuth()) return;
    setQuoting(true);
  }

  async function saveImages() {
    setMenu(false);
    try {
      for (const [i, u] of post.images.entries()) {
        const blob = await (await fetch(u)).blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `omdot-${post.id.slice(0, 8)}-${i + 1}.${(blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch { toast.error(tr("Could not save the image")); }
  }

  async function hide() {
    setMenu(false);
    if (needAuth()) return;
    await fetch(`/api/posts/${post.id}/hide`, { method: "POST" });
    onRemoved?.(post.id);
  }

  async function report() {
    setMenu(false);
    if (needAuth()) return;
    const r = await fetch(`/api/posts/${post.id}/report`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (r.ok) toast.success(tr("Thanks, we will review this post"));
    else toast.error(tr((await r.json().catch(() => ({}))).error ?? "Something went wrong"));
  }

  async function pinToProfile() {
    setMenu(false);
    const r = await fetch("/api/profile/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postId: post.id }) });
    if (r.ok) toast.success(tr("Pinned to your profile")); else toast.error(tr("Something went wrong"));
  }

  async function remove() {
    setMenu(false);
    const r = await fetch(`/api/posts/${post.id}`, { method: "DELETE" });
    if (r.ok) onRemoved?.(post.id); else toast.error(tr("Something went wrong"));
  }

  const menuItems = (
    <div className="absolute right-0 top-9 z-20 w-52 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
      {post.images.length > 0 && (
        <button onClick={saveImages} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
          <Download className="size-[18px]" />{tr("Save image")}
        </button>
      )}
      {post.mine && (
        <button onClick={pinToProfile} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
          <Pin className="size-[18px]" />{tr("Pin to profile")}
        </button>
      )}
      {post.mine ? (
        <button onClick={remove} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-down hover:bg-muted">
          <Trash2 className="size-[18px]" />{tr("Delete")}
        </button>
      ) : (
        <>
          <button onClick={hide} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
            <EyeOff className="size-[18px]" />{tr("Hide this post")}
          </button>
          <button onClick={report} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-down hover:bg-muted">
            <Flag className="size-[18px]" />{tr("Report")}
          </button>
        </>
      )}
    </div>
  );

  const count = (n: number, onClick?: () => void) => n > 0 && (
    onClick
      ? <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={tr("Post activity")} className="num -mx-1 whitespace-nowrap rounded-md px-1 py-1 text-[14px] hover:underline">{compactCount(n)}</button>
      : <span className="num whitespace-nowrap text-[14px]">{compactCount(n)}</span>
  );
  // Fil : la bulle ouvre la page du post (le Thread) ; page d'un article : `onComments`
  const openThread = () => (onComments ? onComments() : detail ? window.dispatchEvent(new CustomEvent("thread-reply-focus")) : router.push(`/post/${post.id}`));

  // Barre d'actions façon Threads : icônes fines et compteurs, le tip Omero en premier
  const actions = (
    <>
      <span className="flex shrink-0 items-center gap-1 text-foreground">
        <button onClick={openTip} aria-label={tr("Send a tip")} className="flex items-center">
          <OmeroHeadIcon filled={post.tipped_by_me || post.warren_by_me} className="size-[22px]" />
        </button>
        {count(post.tip_total ?? 0, () => setSupporters("tips"))}
        {(post.warren_total ?? 0) > 0 && <WarrenSum n={post.warren_total!} />}
      </span>
      <span className="flex shrink-0 items-center gap-1 text-foreground">
        <button onClick={like} aria-label={tr("Like")} className="flex items-center">
          <BurstHeart liked={!!post.liked_by_me} size={22} className="text-foreground" />
        </button>
        {count(post.like_count, () => setSupporters("likes"))}
      </span>
      <button onClick={openThread} aria-label={tr("Replies")} className="flex shrink-0 items-center gap-1 text-foreground">
        <MessageCircle className="size-[21px] -scale-x-100" strokeWidth={1.7} />
        {count(post.reply_count)}
      </button>
      <div className="relative shrink-0">
        <button onClick={() => setRepostMenu((v) => !v)} aria-label={tr("Repost")} className={`flex items-center gap-1 ${post.reposted_by_me ? "text-[#00ba7c]" : "text-foreground"}`}>
          <Repeat2 className="size-[22px]" strokeWidth={post.reposted_by_me ? 2.3 : 1.7} />
          {count(post.repost_count)}
        </button>
        {/* Comme sur X : une feuille en bas de l'écran avec Republier et Citer, puis Annuler */}
        {repostMenu && (
          <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/50 sm:items-center" onClick={(e) => { e.stopPropagation(); setRepostMenu(false); }}>
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm whitespace-normal rounded-t-[22px] bg-card px-2 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 sm:rounded-[22px]">
              <span aria-hidden className="mx-auto mb-2 block h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />
              <button onClick={repost} className={`flex w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left text-[16px] font-bold hover:bg-muted ${post.reposted_by_me ? "text-down" : "text-foreground"}`}>
                <Repeat2 className="size-[22px]" />{post.reposted_by_me ? tr("Undo repost") : tr("Repost")}
              </button>
              <button onClick={quote} className="flex w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left text-[16px] font-bold text-foreground hover:bg-muted">
                <Quote className="size-[22px]" />{tr("Quote")}
              </button>
              <button onClick={() => setRepostMenu(false)} className="mt-1 h-12 w-full rounded-full border border-border text-[16px] font-bold text-foreground hover:bg-muted">{tr("Cancel")}</button>
            </div>
          </div>
        )}
      </div>
      {/* Vues, visibles directement comme sur X */}
      {post.view_count > 0 && (
        <span className="flex shrink-0 items-center gap-1 text-muted-foreground" title={tr("Views")}>
          <BarChart2 className="size-[19px]" strokeWidth={1.8} />{count(post.view_count)}
        </span>
      )}
      <button onClick={bookmark} aria-label={tr(post.bookmarked_by_me ? "Remove from bookmarks" : "Bookmark")} className={`flex shrink-0 items-center ${post.bookmarked_by_me ? "text-[#34a4f1]" : "text-foreground"}`}>
        <Bookmark className="size-[20px]" strokeWidth={1.7} fill={post.bookmarked_by_me ? "currentColor" : "none"} />
      </button>
      {/* Dans le fil, le partage passe en haut à droite du post (place pour les vues) */}
      {detail && <button onClick={share} aria-label={tr("Share")} className="shrink-0 text-foreground"><Send className="size-[20px]" strokeWidth={1.7} /></button>}
    </>
  );

  // À droite : les 3 plus gros tippeurs. Un clic ouvre les statistiques du post (tips et likes).
  const tippers = post.tipper_avatars?.length > 0 ? (
    <button onClick={() => setSupporters("tips")} aria-label={tr("Post activity")} className="flex shrink-0">
      {post.tipper_avatars.map((a, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={a} alt="" className="-ml-3 size-[22px] rounded-full border-2 border-[#a3e635] bg-muted object-cover first:ml-0" />
      ))}
    </button>
  ) : null;

  const sheets = (
    <>
      {tipping && (
        <TipHub to={post.author} postId={post.id} name={name} onClose={() => setTipping(false)}
          onSent={(kind, v) => setPost((p) => (kind === "omero" ? { ...p, tip_total: v, tipped_by_me: true } : kind === "warren" ? { ...p, warren_total: (p.warren_total ?? 0) + v, warren_by_me: true } : p))} />
      )}
      {supporters && <SupportersSheet postId={post.id} initialTab={supporters} onClose={() => setSupporters(null)} />}
    </>
  );

  if (bar) {
    return (
      <div className="fixed inset-x-3 bottom-[88px] z-30 rounded-2xl border border-border bg-background/95 shadow-xl backdrop-blur md:inset-x-0 md:bottom-0 md:rounded-none md:border-x-0 md:border-b-0 md:shadow-none">
        <div className="mx-auto flex max-w-2xl flex-nowrap items-center gap-2.5 whitespace-nowrap px-4 py-3 min-[390px]:gap-3">{actions}<div className={`ml-auto shrink-0 pl-1 ${detail ? "flex" : "hidden min-[430px]:flex"}`}>{tippers}</div></div>
        {sheets}
        {quoting && (
          <ComposeModal
            quote={{ id: post.id, author: post.author, author_name: post.author_name, author_avatar: post.author_avatar, body: post.article?.title ?? post.body, images: [], created_at: post.created_at }}
            onClose={() => setQuoting(false)}
            onPosted={(p) => { setPost((x) => ({ ...x, repost_count: x.repost_count + 1 })); window.dispatchEvent(new CustomEvent("feed-post-created", { detail: p })); toast.success(tr("Posted to the feed")); }}
          />
        )}
        <ShareSheet open={sharing} onClose={() => setSharing(false)} images={[`/api/og/post/${post.id}`]} portrait withRef fileName="omdot-post.png" url={`/article/${post.id}`}
          text={post.article?.title ?? post.body.slice(0, 120)} perks={POST_PERKS} feed={false} />
      </div>
    );
  }

  const avatar = (size: number) => (
    <ProfileHoverCard wallet={post.author} className="shrink-0"><Link href={`/profile/${post.author}`} onClick={(e) => e.stopPropagation()} className="block">{borderOf(post.author_border)
      // Bordure gagnée en tradant sur OM
      ? <TradeBorderWrap id={post.author_border} size={size}><Avatar src={post.author_avatar} name={name} size={size} /></TradeBorderWrap>
      : animOf(post.author_anim) || post.author_crown
      // Animation d'avatar choisie sur le profil (et couronne royale), aussi dans le fil
      ? <ProfileAnim anim={animOf(post.author_anim)?.id ?? null} crown={!!post.author_crown} size={size}><Avatar src={post.author_avatar} name={name} size={size} /></ProfileAnim>
      : post.author_frame ? <FrameWrap frame={post.author_frame} small><Avatar src={post.author_avatar} name={name} size={size} /></FrameWrap> : <Avatar src={post.author_avatar} name={name} size={size} />}</Link></ProfileHoverCard>
  );
  // « + » sur l'avatar : suivre l'auteur en un geste (comme Threads)
  const followDot = !post.mine && !post.following_author && (
    <button onClick={(e) => { e.stopPropagation(); void follow(); }} aria-label={tr("Follow")}
      className="absolute -bottom-0.5 -right-0.5 z-10 flex size-[20px] items-center justify-center rounded-full border-2 border-background bg-foreground text-background">
      <Plus className="size-3" strokeWidth={3.2} />
    </button>
  );
  const nameRow = (
    <ProfileHoverCard wallet={post.author} className="flex min-w-0">
      <Link href={`/profile/${post.author}`} onClick={(e) => e.stopPropagation()} className="flex min-w-0 items-center gap-1 text-[15px] font-semibold text-foreground hover:underline">
        <span className="truncate">{name}</span>
        <OctoBadge totalOcto={post.author_octo} size={15} wallet={post.author} />
      </Link>
    </ProfileHoverCard>
  );
  const more = (
    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button onClick={() => setMenu((v) => !v)} aria-label={tr("More")} className="-mr-1.5 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
        <MoreHorizontal className="size-5" />
      </button>
      {menu && <div onMouseLeave={() => setMenu(false)}>{menuItems}</div>}
    </div>
  );
  const context = (
    <>
      {post.pinned && (
        <p className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><Pin className="size-4" />{tr("Pinned by community mods")}</p>
      )}
      {post.community && !hideCommunity && (
        <Link href={`/c/${post.community.slug}`} onClick={(e) => e.stopPropagation()} className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-muted-foreground hover:text-foreground">
          {post.community.logo_src
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={thumb(post.community.logo_src, 16)} alt="" className="size-4 rounded-[4px] object-cover" />
            : <Users className="size-4" />}
          <span className="truncate">{post.community.name}</span>
        </Link>
      )}
      {post.reposted_by && (
        <Link href={`/profile/${post.reposted_by.wallet}`} onClick={(e) => e.stopPropagation()} className={`mb-1 flex items-center gap-3 text-[13px] font-bold text-muted-foreground hover:underline ${detail ? "" : "-ml-[52px]"}`}>
          <span className="flex w-10 shrink-0 justify-end"><Repeat2 className="size-4" strokeWidth={2.2} /></span>
          <span className="truncate">{walletAddress && post.reposted_by.wallet === walletAddress ? tr("You reposted") : tr("{name} reposted", { name: post.reposted_by.name ?? shortAddress(post.reposted_by.wallet) })}</span>
          <OctoBadge totalOcto={post.reposted_by.octo ?? 0} size={14} wallet={post.reposted_by.wallet} />
        </Link>
      )}
    </>
  );
  const content = (
    <>
      {post.article
        ? <ArticleCard post={post} />
        : post.body && <div className="-mx-1"><PostText postId={post.id} body={post.body} mentions={post.mentions ?? {}} hideUrl={!!post.market} /></div>}
      {post.bag && <div onClick={(e) => e.stopPropagation()}><BagCard postId={post.id} bag={post.bag} author={post.author} authorName={name} mine={!!post.mine} authorOcto={post.author_octo ?? 0} /></div>}
      {post.market && <div onClick={(e) => e.stopPropagation()}><MarketCard m={post.market} postId={post.id} /></div>}
      {post.quoted && <div className="mt-2.5"><QuotedCard q={post.quoted} /></div>}
      {post.images.length > 0 && <div className="mt-2.5"><Media post={post} full={detail} onOpen={setViewer} /></div>}
      {(shared || post.ticker || (cashtags.length > 0 && !post.market?.price_ticker && !post.bag)) && (
        <div onClick={(e) => e.stopPropagation()}>
          {shared ? (
            // Token partagé par lien : pris à son adresse exacte (un ticker peut appartenir à plusieurs tokens)
            <SharedTokenCard mint={shared.mint} chain={shared.chain} />
          ) : post.ticker ? (
            <TokenCardView ticker={post.ticker} author={post.author} postId={post.id} />
          ) : cashtags.length === 1 ? <LivePrice mini symbol={cashtags[0]} /> : <TickerPills symbols={cashtags} />}
        </div>
      )}
      <div className={`mt-2 flex flex-nowrap items-center whitespace-nowrap py-1 ${detail ? "gap-4 min-[390px]:gap-5" : "gap-3 min-[400px]:gap-4"}`} onClick={(e) => e.stopPropagation()}>{actions}<div className={`ml-auto shrink-0 pl-1 ${detail ? "flex" : "hidden min-[430px]:flex"}`}>{tippers}</div></div>
    </>
  );
  // Clic sur le post (hors liens et boutons) : ouvre le Thread
  const open = (e: React.MouseEvent) => {
    if (detail) return;
    const t = e.target as HTMLElement;
    if (t.closest("a,button,input,textarea,video,[role=button]") || window.getSelection()?.toString()) return;
    router.push(`/post/${post.id}`);
  };

  const viewerEl = viewer !== null && (
    <MediaViewer images={post.images} start={viewer} onClose={() => setViewer(null)} author={{ wallet: post.author, name, avatar: post.author_avatar }}
      text={post.body} actions={actions} replyHref={`/post/${post.id}`} />
  );

  return (
    <article ref={root} onClick={open} className={detail ? "px-4 pb-2 pt-3" : "cursor-pointer px-4 pb-2 pt-3.5"}>
      {detail ? (
        <>
          {context}
          {/* Page du Thread : l'auteur en haut, le texte et les médias sur toute la largeur */}
          <div className="mb-2 flex items-center gap-3">
            <div className="relative shrink-0">{avatar(40)}</div>
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              {nameRow}
              <TokenPill token={post.author_token} size={15} />
              <span className="shrink-0 text-[15px] text-muted-foreground">{shortAgo(post.created_at, tr)}</span>
            </div>
            {!post.mine && !post.following_author && (
              <button onClick={follow} className="h-8 shrink-0 rounded-[10px] bg-foreground px-4 text-[14px] font-semibold text-background">{tr("Follow")}</button>
            )}
            {more}
          </div>
          {content}
        </>
      ) : (
        <>
          <div className="pl-[52px]">{context}</div>
          <div className="flex gap-3">
            {/* Colonne de 40 px, comme celle de la réponse : le trait tombe pile au centre des deux photos */}
            <div className="flex w-10 shrink-0 flex-col items-center">
              <div className="relative h-fit">{avatar(40)}{followDot}</div>
              {/* Trait continu jusqu'à l'avatar de la réponse (il passe sous l'avatar, sans coupure) */}
              {post.top_reply && <span aria-hidden className="thread-flow relative z-0 mt-1 -mb-6 w-0.5 flex-1 rounded-t-full" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                {nameRow}
                <TokenPill token={post.author_token} size={15} />
                <span className="shrink-0 text-[15px] text-muted-foreground">{shortAgo(post.created_at, tr)}</span>
                <span className="ml-auto" />
                <button onClick={(e) => { e.stopPropagation(); share(); }} aria-label={tr("Share")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><Send className="size-[17px]" strokeWidth={1.8} /></button>
                {more}
              </div>
              {content}
            </div>
          </div>
          {/* Réponse qui a reçu le plus d'attention, reliée au post par un trait (comme sur X) */}
          {post.top_reply && (
            <div role="link" tabIndex={0} onClick={(e) => { e.stopPropagation(); router.push(`/post/${post.id}`); }} onKeyDown={(e) => e.key === "Enter" && router.push(`/post/${post.id}`)} className="flex cursor-pointer gap-3">
              {/* Même colonne et même taille de photo que le post, le trait arrive jusqu'à elle sans coupure */}
              <div className="flex w-10 shrink-0 flex-col items-center">
                <span aria-hidden className="h-2" />
                <span className="relative z-10 flex"><FlairAvatar src={post.top_reply.avatar} size={40} flair={post.top_reply.flair} /></span>
              </div>
              <div className="min-w-0 flex-1 pt-2">
                <div className="flex min-w-0 items-center gap-1.5 text-[15px]">
                  <span className="truncate font-bold text-foreground">{post.top_reply.name ?? shortAddress(post.top_reply.author)}</span>
                  <OctoBadge totalOcto={post.top_reply.author_octo ?? 0} size={14} wallet={post.top_reply.author} />
                  {post.top_reply.username && <span className="min-w-0 truncate text-muted-foreground">@{post.top_reply.username}</span>}
                  <span className="shrink-0 text-muted-foreground">· {shortAgo(post.top_reply.created_at, tr)}</span>
                </div>
                <p className="line-clamp-4 whitespace-pre-line break-words text-[15px] leading-snug text-foreground">{post.top_reply.body}</p>
                {/* Mêmes actions que sous un post, comme sur X : tip $WARREN, j'aime, réponses, vues */}
                <div onClick={(e) => e.stopPropagation()} className="num mt-2 flex cursor-default items-center gap-5 text-[14px] text-foreground">
                  <OmeroTipButton to={post.top_reply.author} name={post.top_reply.name ?? shortAddress(post.top_reply.author)} postId={post.id} replyId={post.top_reply.id} size={20} total={post.top_reply.warren_total ?? 0} tippedByMe={!!post.top_reply.warren_by_me} />
                  <span className="flex items-center gap-1">
                    <button onClick={likeTopReply} aria-label={tr("Like")} aria-pressed={!!post.top_reply.liked_by_me} className="flex items-center"><BurstHeart liked={!!post.top_reply.liked_by_me} size={20} className="text-foreground" /></button>
                    {post.top_reply.like_count > 0 && <span>{compactCount(post.top_reply.like_count)}</span>}
                  </span>
                  <button onClick={() => router.push(`/post/${post.id}`)} aria-label={tr("Replies")} className="flex items-center gap-1">
                    <MessageCircle className="size-[19px] -scale-x-100" strokeWidth={1.7} />{post.top_reply.reply_count > 0 && compactCount(post.top_reply.reply_count)}
                  </button>
                  {(post.top_reply.view_count ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-muted-foreground" title={tr("Views")}><BarChart2 className="size-[18px]" strokeWidth={1.8} />{compactCount(post.top_reply.view_count!)}</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {quoting && (
        <ComposeModal
          quote={{ id: post.id, author: post.author, author_name: post.author_name, author_avatar: post.author_avatar, body: post.body, images: post.images, created_at: post.created_at }}
          onClose={() => setQuoting(false)}
          onPosted={(p) => {
            setPost((x) => ({ ...x, repost_count: x.repost_count + 1 }));
            window.dispatchEvent(new CustomEvent("feed-post-created", { detail: p }));
            toast.success(tr("Posted to the feed"));
          }}
        />
      )}
      {sheets}
      <ShareSheet
        open={sharing}
        onClose={() => setSharing(false)}
        images={[`/api/og/post/${post.id}`]} portrait withRef fileName="omdot-post.png"
        url={post.article ? `/article/${post.id}` : `/post/${post.id}`}
        text={(post.body || "").replace(/\s+/g, " ").trim().slice(0, 120) || tr("Post on OMdotfun")}
        perks={POST_PERKS}
        feed={false}
      />
      {viewerEl}
    </article>
  );
}

