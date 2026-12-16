"use client";

/** Mes signets : les posts que j'ai enregistrés (privé), du plus récent au plus ancien, avec « voir plus ». */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { PostCard } from "@/components/social/post-card";
import type { FeedPost } from "@/lib/social/posts";

export function BookmarksView() {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const load = useCallback(async (before?: string) => {
    const r = await fetch(`/api/bookmarks${before ? `?before=${encodeURIComponent(before)}` : ""}`, { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setPosts((p) => [...(before ? p ?? [] : []), ...((j?.posts ?? []) as FeedPost[])]);
    setNext(j?.next ?? null);
  }, []);
  useEffect(() => { if (isAuthenticated) void load(); }, [isAuthenticated, load]);

  return (
    <div className="mx-auto max-w-2xl pb-28">
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/95 px-3 py-2.5 backdrop-blur">
        <Link href="/" aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></Link>
        <h1 className="text-[20px] font-bold">{tr("Bookmarks")}</h1>
      </div>
      {!isAuthenticated ? (
        <div className="py-16 text-center"><button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button></div>
      ) : posts === null ? (
        <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>
      ) : posts.length === 0 ? (
        <div className="px-8 py-16 text-center">
          <Bookmark className="mx-auto size-10 text-muted-foreground" strokeWidth={1.5} />
          <p className="mt-4 text-[22px] font-extrabold">{tr("Save posts for later")}</p>
          <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted-foreground">{tr("Tap the bookmark under a post to find it here. Only you can see your bookmarks.")}</p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {posts.map((p) => <PostCard key={p.id} post={p} onRemoved={(id) => setPosts((l) => l?.filter((x) => x.id !== id) ?? l)} />)}
          {next && (
            <div className="flex justify-center py-5">
              <button onClick={async () => { setMore(true); await load(next); setMore(false); }} disabled={more} className="flex h-10 items-center gap-2 rounded-full bg-muted px-5 text-[14px] font-semibold disabled:opacity-50">{more && <Mirage className="size-4" />}{tr("Show more")}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
