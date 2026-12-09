"use client";

import { useEffect, useState } from "react";
import type { ActivityItem, CreatedToken, CreatedMarket } from "@/services/profile-service";
import { ProfileActivityList } from "./profile-activity-list";
import { ProfileTokensList } from "./profile-tokens-list";
import { ProfileMarketsList } from "./profile-markets-list";
import { useT } from "@/lib/i18n";
import { PostCard } from "@/components/social/post-card";
import type { FeedPost } from "@/lib/social/posts";
import Link from "next/link";
import { Pin } from "lucide-react";
import { useIsMine } from "@/components/profile/profile-social";
import { shortAddress } from "@/lib/format";

/** « Épinglé » au-dessus du post, comme sur X ; le propriétaire peut le désépingler. */
function PinnedLabel({ postId, wallet, onUnpin }: { postId: string; wallet: string; onUnpin: () => void }) {
  const { tr } = useT();
  const mine = useIsMine(wallet);
  async function unpin() {
    const r = await fetch("/api/profile/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postId: null }) });
    if (r.ok) onUnpin();
  }
  return (
    <div data-post={postId} className="flex items-center gap-2 px-4 pt-3 text-[13px] font-bold text-muted-foreground">
      <Pin className="size-3.5 fill-current" />{tr("Pinned")}
      {mine && <button onClick={unpin} className="ml-auto text-[12px] font-semibold hover:text-foreground">{tr("Unpin")}</button>}
    </div>
  );
}

function ProfilePosts({ wallet, kind = "posts", pinnedId = null }: { wallet: string; kind?: "posts" | "reposts" | "media"; pinnedId?: string | null }) {
  const { tr } = useT();
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  useEffect(() => {
    let off = false;
    setPosts(null);
    fetch(`/api/posts?author=${encodeURIComponent(wallet)}&kind=${kind}&limit=20`, { cache: "no-store" })
      .then((r) => r.json())
      .then(async (j) => {
        let list = (j.posts ?? []) as FeedPost[];
        // Post épinglé : en tête de la liste, comme sur X
        if (pinnedId) {
          const pin = list.find((x) => x.id === pinnedId) ?? (await fetch(`/api/posts/${pinnedId}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((x) => x?.post ?? null).catch(() => null));
          if (pin) list = [{ ...pin, pinned: true } as FeedPost & { pinned: boolean }, ...list.filter((x) => x.id !== pinnedId)];
        }
        if (!off) setPosts(list);
      })
      .catch(() => !off && setPosts([]));
    return () => { off = true; };
  }, [wallet, kind]);
  if (!posts) return <div className="h-40 animate-pulse rounded-3xl bg-muted/30" />;
  if (posts.length === 0) return <p className="py-12 text-center text-sm text-muted-foreground">{tr(kind === "reposts" ? "No reposts yet." : kind === "media" ? "No media yet." : "No posts yet.")}</p>;
  return (
    <div className="divide-y divide-border">
      {posts.map((p) => (
        <div key={p.feed_key ?? p.id}>
          {(p as FeedPost & { pinned?: boolean }).pinned && <PinnedLabel postId={p.id} wallet={wallet} onUnpin={() => setPosts((l) => (l ?? []).map((x) => (x.id === p.id ? { ...x, pinned: false } as FeedPost : x)))} />}
          <PostCard post={p} onRemoved={(id) => setPosts((l) => (l ?? []).filter((x) => x.id !== id))} />
        </div>
      ))}
    </div>
  );
}

type ReplyRow = { id: string; post_id: string; body: string; created_at: string; author_name: string | null; author_avatar: string | null; author_octo: number; parent: { author: string; author_name: string | null; excerpt: string } };

/** Onglet « Réponses » : les réponses du compte, avec le post auquel il répond. */
function ProfileReplies({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const [list, setList] = useState<ReplyRow[] | null>(null);
  useEffect(() => {
    let off = false;
    fetch(`/api/replies?author=${encodeURIComponent(wallet)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => !off && setList(j.replies ?? [])).catch(() => !off && setList([]));
    return () => { off = true; };
  }, [wallet]);
  if (!list) return <div className="h-40 animate-pulse rounded-3xl bg-muted/30" />;
  if (list.length === 0) return <p className="py-12 text-center text-sm text-muted-foreground">{tr("No replies yet.")}</p>;
  return (
    <div className="divide-y divide-border">
      {list.map((r) => (
        <Link key={r.id} href={`/post/${r.post_id}`} className="block px-1 py-3 hover:bg-muted/40">
          <p className="text-[13px] text-muted-foreground">{tr("Replying to")} <span className="font-semibold text-primary">{r.parent.author_name ?? shortAddress(r.parent.author)}</span></p>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-muted-foreground">{r.parent.excerpt}</p>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[15px] text-foreground">{r.body}</p>
        </Link>
      ))}
    </div>
  );
}

type Tab = "posts" | "replies" | "reposts" | "media" | "activity" | "tokens" | "markets";

/** One scrollable tab row: Recent activity / Tokens launched / Markets created. */
export function ProfileTabs({
  activity, volume, tokens, markets, wallet, pinnedId = null,
}: {
  pinnedId?: string | null;
  activity: ActivityItem[];
  volume: { usdc: number; clt: number };
  tokens: CreatedToken[];
  markets: CreatedMarket[];
  wallet: string;
}) {
  const { tr } = useT();
  const tabs: { id: Tab; label: string }[] = [
    { id: "posts" as const, label: tr("Posts") },
    { id: "replies" as const, label: tr("Replies") },
    { id: "reposts" as const, label: tr("Reposts") },
    { id: "media" as const, label: tr("Media") },
    ...(activity.length ? [{ id: "activity" as const, label: tr("Recent activity") }] : []),
    ...(tokens.length ? [{ id: "tokens" as const, label: tr("Tokens launched") }] : []),
    ...(markets.length ? [{ id: "markets" as const, label: tr("Markets created") }] : []),
  ];
  const [tab, setTab] = useState<Tab | null>(null);
  const current = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;

  return (
    <div>
      <div
        role="tablist"
        className="mb-3 flex gap-5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={current === t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 border-b-2 pb-1 text-lg font-bold tracking-tight transition-colors ${
              current === t.id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {current === "posts" && <ProfilePosts wallet={wallet} pinnedId={pinnedId} />}
      {current === "replies" && <ProfileReplies wallet={wallet} />}
      {current === "reposts" && <ProfilePosts wallet={wallet} kind="reposts" />}
      {current === "media" && <ProfilePosts wallet={wallet} kind="media" />}
      {current === "activity" && <ProfileActivityList items={activity} volume={volume} />}
      {current === "tokens" && <ProfileTokensList tokens={tokens} />}
      {current === "markets" && <ProfileMarketsList markets={markets} />}
    </div>
  );
}
