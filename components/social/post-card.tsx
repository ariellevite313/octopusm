"use client";

import { BurstHeart } from "@/components/motion/moments";
import { avatarOr } from "@/lib/default-avatar";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Download, EyeOff, Flag, Heart, MessageCircle, MoreVertical, Eye, Send, Trash2, Repeat2, Quote, Pin, Users,
} from "lucide-react";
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
import { PostReplies } from "./post-replies";
import { useContentTranslation } from "./translate-toggle";
import { ShareSheet, POST_PERKS } from "@/components/shared/share-sheet";
import { OmeroHeadIcon } from "@/components/shared/omero-head-icon";
import { TipSheet } from "./tip-sheet";
import { SupportersSheet } from "./supporters-sheet";
import { FrameWrap } from "@/components/profile/profile-flair";
import { ProfileAnim } from "@/components/profile/profile-anim";
import { TradeBorderWrap } from "@/components/profile/trade-border";
import { borderOf } from "@/lib/trade-borders";
import { animOf } from "@/lib/profile-anims";
import { compactCount } from "@/lib/social/tips";
import { ArticleCard } from "./article-card";
import { BagCard } from "./chill";
import { ProfileHoverCard } from "./profile-hover-card";
import { Mirage } from "@/components/shared/mirage";

function ago(iso: string, tr: (s: string, v?: Record<string, string | number>) => string) {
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
  const inner = <img src={avatarOr(src)} alt="" className="size-full rounded-full object-cover" />;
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
  // Le lien d'un post X est remplacé par sa carte
  if (xs) text = text.replace(new RegExp(X_STATUS_RE.source, "gi"), "").replace(/\n{3,}/g, "\n\n").trim();
  useEffect(() => {
    const el = ref.current;
    if (el && !open) setClamped(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  if (!text && !xs) return null;
  const parts = text.split(TOKEN_SPLIT);
  return (
    <div className="px-1">
      {text && <>
      <div ref={ref} className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground ${open ? "" : "line-clamp-4"}`}>
        {parts.map((p, i) => {
          if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className="font-semibold text-primary hover:underline">{p.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)}{p.replace(/^https?:\/\/(www\.)?/, "").length > 40 ? "..." : ""}</a>;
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
    </div>
  );
}

function Media({
  post, children,
}: { post: FeedPost; children: React.ReactNode }) {
  const two = post.images.length > 1;
  return (
    <div className="relative overflow-hidden rounded-[26px] bg-muted">
      {/* Fond flou fait de l'image elle-même */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={post.images[0]} alt="" aria-hidden className="absolute inset-0 size-full scale-125 object-cover opacity-90 blur-2xl" />
      {two ? (
        <div className="relative grid grid-cols-2 gap-[3px]">
          {post.images.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt="" className="aspect-square w-full object-cover" loading="lazy" />
          ))}
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.images[0]} alt="" className="relative mx-auto block max-h-[460px] w-full object-contain" loading="lazy" />
      )}
      {children}
    </div>
  );
}

/**
 * `bar` : seulement la barre d'actions, fixée en bas (page d'un article) ; `onComments` y remplace l'ouverture
 * des réponses sous la carte.
 */
export function PostCard({ post: initial, onRemoved, bar = false, onComments, hideCommunity = false }: { post: FeedPost; onRemoved?: (id: string) => void; bar?: boolean; onComments?: () => void; hideCommunity?: boolean }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [repostMenu, setRepostMenu] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [tipping, setTipping] = useState(false);
  const [supporters, setSupporters] = useState<"tips" | "likes" | null>(null);
  const root = useRef<HTMLElement>(null);
  const viewed = useRef(false);

  const name = post.author_name ?? shortAddress(post.author);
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
        io.disconnect();
      }
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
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

  async function like() {
    if (needAuth()) return;
    setPost((p) => ({ ...p, liked_by_me: !p.liked_by_me, like_count: p.like_count + (p.liked_by_me ? -1 : 1) }));
    const r = await fetch(`/api/posts/${post.id}/like`, { method: "POST" });
    if (r.ok) { const j = await r.json(); setPost((p) => ({ ...p, liked_by_me: j.liked, like_count: j.like_count })); }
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
    setBusy(true);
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
    setBusy(false);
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
    <div className="absolute right-3 top-12 z-20 w-52 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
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
      ? <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={tr("Post activity")} className="num -mx-1 whitespace-nowrap rounded-md px-1 py-1 text-[13px] font-semibold hover:underline">{compactCount(n)}</button>
      : <span className="num whitespace-nowrap text-[13px] font-semibold">{compactCount(n)}</span>
  );

  const actions = (
    <>
      <span className="flex shrink-0 items-center gap-1 text-foreground">
        <button onClick={openTip} aria-label={tr("Send OMERO")} className="flex items-center">
          <OmeroHeadIcon filled={post.tipped_by_me} className="size-[24px]" />
        </button>
        {count(post.tip_total ?? 0, () => setSupporters("tips"))}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <button onClick={like} aria-label={tr("Like")} className="flex items-center">
          <BurstHeart liked={!!post.liked_by_me} size={24} className="text-foreground" />
        </button>
        {count(post.like_count, () => setSupporters("likes"))}
      </span>
      <button onClick={() => (onComments ? onComments() : setShowReplies((v) => !v))} aria-label={tr("Replies")} className="flex shrink-0 items-center gap-1 text-foreground">
        <MessageCircle className="size-[23px]" strokeWidth={1.9} />
        {count(post.reply_count)}
      </button>
      <div className="relative shrink-0">
        <button onClick={() => setRepostMenu((v) => !v)} aria-label={tr("Repost")} className={`flex items-center gap-1 ${post.reposted_by_me ? "text-up" : "text-foreground"}`}>
          <Repeat2 className="size-[23px]" strokeWidth={post.reposted_by_me ? 2.4 : 1.9} />
          {count(post.repost_count)}
        </button>
        {repostMenu && (
          <div onMouseLeave={() => setRepostMenu(false)} className="absolute bottom-9 left-0 z-30 w-48 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
            <button onClick={repost} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
              <Repeat2 className="size-[18px]" />{post.reposted_by_me ? tr("Undo repost") : tr("Repost")}
            </button>
            <button onClick={quote} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
              <Quote className="size-[18px]" />{tr("Quote")}
            </button>
          </div>
        )}
      </div>
      <button onClick={share} aria-label={tr("Share")} className="shrink-0 text-foreground"><Send className="size-[22px]" strokeWidth={1.9} /></button>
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
        <TipSheet postId={post.id} recipientName={name} onClose={() => setTipping(false)}
          onSent={(total) => setPost((p) => ({ ...p, tip_total: total, tipped_by_me: true }))} />
      )}
      {supporters && <SupportersSheet postId={post.id} initialTab={supporters} onClose={() => setSupporters(null)} />}
    </>
  );

  if (bar) {
    return (
      <div className="fixed inset-x-3 bottom-[88px] z-30 rounded-2xl border border-border bg-background/95 shadow-xl backdrop-blur md:inset-x-0 md:bottom-0 md:rounded-none md:border-x-0 md:border-b-0 md:shadow-none">
        <div className="mx-auto flex max-w-2xl flex-nowrap items-center gap-2.5 whitespace-nowrap px-4 py-3 min-[390px]:gap-3">{actions}<div className="ml-auto flex shrink-0 pl-1">{tippers}</div></div>
        {sheets}
        {quoting && (
          <ComposeModal
            quote={{ id: post.id, author: post.author, author_name: post.author_name, author_avatar: post.author_avatar, body: post.article?.title ?? post.body, images: [], created_at: post.created_at }}
            onClose={() => setQuoting(false)}
            onPosted={(p) => { setPost((x) => ({ ...x, repost_count: x.repost_count + 1 })); window.dispatchEvent(new CustomEvent("feed-post-created", { detail: p })); toast.success(tr("Posted to the feed")); }}
          />
        )}
        <ShareSheet open={sharing} onClose={() => setSharing(false)} images={[`/post/${post.id}/opengraph-image`]} url={`/article/${post.id}`}
          text={post.article?.title ?? post.body.slice(0, 120)} perks={POST_PERKS} feed={false} />
      </div>
    );
  }

  return (
    <article ref={root} className="px-4 py-5">
      {post.pinned && (
        <p className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-muted-foreground"><Pin className="size-4" />{tr("Pinned by community mods")}</p>
      )}
      {post.community && !hideCommunity && (
        <Link href={`/c/${post.community.slug}`} className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground">
          {post.community.logo_src
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={post.community.logo_src} alt="" className="size-4 rounded-[4px] object-cover" />
            : <Users className="size-4" />}
          <span className="truncate">{post.community.name}</span>
        </Link>
      )}
      {post.reposted_by && (
        <Link href={`/profile/${post.reposted_by.wallet}`} className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground">
          <Repeat2 className="size-4" />
          {tr("{name} reposted", { name: post.reposted_by.name ?? shortAddress(post.reposted_by.wallet) })}
        </Link>
      )}
      {/* Auteur */}
      <div className="mb-3 flex items-center gap-3 px-1">
        <ProfileHoverCard wallet={post.author} className="shrink-0"><Link href={`/profile/${post.author}`} className="block">{borderOf(post.author_border)
          // Bordure gagnée en tradant sur OM
          ? <TradeBorderWrap id={post.author_border} size={44}><Avatar src={post.author_avatar} name={name} /></TradeBorderWrap>
          : animOf(post.author_anim) || post.author_crown
          // Animation d'avatar choisie sur le profil (et couronne royale), aussi dans le fil
          ? <ProfileAnim anim={animOf(post.author_anim)?.id ?? null} crown={!!post.author_crown} size={44}><Avatar src={post.author_avatar} name={name} /></ProfileAnim>
          : post.author_frame ? <FrameWrap frame={post.author_frame} small><Avatar src={post.author_avatar} name={name} /></FrameWrap> : <Avatar src={post.author_avatar} name={name} ring />}</Link></ProfileHoverCard>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <ProfileHoverCard wallet={post.author} className="flex min-w-0">
              <Link href={`/profile/${post.author}`} className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold text-foreground">
                <span className="truncate">{name}</span>
                <OctoBadge totalOcto={post.author_octo} size={16} />
              </Link>
            </ProfileHoverCard>
            <TokenPill token={post.author_token} size={16} />
          </div>
          <p className="text-xs text-muted-foreground">{ago(post.created_at, tr)}</p>
        </div>
        {!post.mine && (
          <button
            onClick={follow}
            className={`shrink-0 rounded-full border px-3.5 py-1 text-[12px] font-bold ${post.following_author ? "border-border text-muted-foreground" : "border-foreground text-foreground"}`}
          >
            {post.following_author ? tr("btn:Following") : tr("Follow")}
          </button>
        )}
        {post.images.length === 0 && (
          <div className="relative">
            <button onClick={() => setMenu((v) => !v)} aria-label={tr("More")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><MoreVertical className="size-[18px]" /></button>
            {menu && <div onMouseLeave={() => setMenu(false)}>{menuItems}</div>}
          </div>
        )}
      </div>

      {post.article
        ? <div className="px-1"><ArticleCard post={post} /></div>
        : post.body && <PostText postId={post.id} body={post.body} mentions={post.mentions ?? {}} hideUrl={!!post.market} />}
      {post.bag && <div className="px-1"><BagCard postId={post.id} bag={post.bag} author={post.author} authorName={name} mine={!!post.mine} authorOcto={post.author_octo ?? 0} /></div>}
      {post.market && <div className="px-1"><MarketCard m={post.market} postId={post.id} /></div>}
      {post.quoted && <div className="mt-3 px-1"><QuotedCard q={post.quoted} /></div>}

      {/* Image (version « entière ») : l'image n'est jamais recouverte, la barre d'actions s'ajoute dessous */}
      {post.images.length > 0 && (
        <div className="mt-3">
          <Media post={post}>
            <button
              onClick={() => setMenu((v) => !v)}
              aria-label={tr("More")}
              className="absolute right-3 top-3 z-10 flex size-9 items-center justify-center rounded-full bg-white/80 text-neutral-900 backdrop-blur"
            >
              {busy ? <Mirage className="size-[18px]" /> : <MoreVertical className="size-[18px]" strokeWidth={2.6} />}
            </button>
            {menu && <div onMouseLeave={() => setMenu(false)}>{menuItems}</div>}
            {/* Barre : encoche en bas à gauche, avatars + likes en bas à droite */}
            <div className="relative flex h-[54px] items-stretch">
              <div className="relative flex min-w-[210px] items-center gap-3.5 whitespace-nowrap rounded-tr-[24px] bg-background pl-3 pr-3">
                <span aria-hidden className="absolute -top-[24px] left-0 size-[24px] bg-[radial-gradient(circle_at_100%_0,transparent_23.5px,var(--background)_24px)]" />
                {actions}
                <span aria-hidden className="absolute -right-[24px] bottom-0 size-[24px] bg-[radial-gradient(circle_at_100%_0,transparent_23.5px,var(--background)_24px)]" />
              </div>
              <div className="relative flex flex-1 items-center justify-end pl-6 pr-3">{tippers}</div>
            </div>
          </Media>
        </div>
      )}

      {post.images.length === 0 && (
        <div className="mt-3 flex flex-nowrap items-center gap-2.5 whitespace-nowrap px-1 min-[390px]:gap-3">{actions}<div className="ml-auto flex shrink-0 pl-1">{tippers}</div></div>
      )}

      <div className="mt-2 flex items-center gap-3 px-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Eye className="size-3.5" /><span className="num">{post.view_count}</span></span>
      </div>

      {shared ? (
        // Token partagé par lien : pris à son adresse exacte (un ticker peut appartenir à plusieurs tokens)
        <div className="px-1"><SharedTokenCard mint={shared.mint} chain={shared.chain} /></div>
      ) : post.ticker ? (
        <div className="px-1"><TokenCardView ticker={post.ticker} author={post.author} postId={post.id} /></div>
      ) : cashtags.length && !post.market?.price_ticker && !post.bag ? (
        <div className="px-1">{cashtags.length === 1 ? <LivePrice mini symbol={cashtags[0]} /> : <TickerPills symbols={cashtags} />}</div>
      ) : null}

      {showReplies && <PostReplies postId={post.id} onCount={(n) => setPost((p) => ({ ...p, reply_count: n }))} />}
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
        images={[`/post/${post.id}/opengraph-image`]}
        url={post.article ? `/article/${post.id}` : `/post/${post.id}`}
        text={(post.body || "").replace(/\s+/g, " ").trim().slice(0, 120) || tr("Post on OMdotfun")}
        perks={POST_PERKS}
        feed={false}
      />
    </article>
  );
}

