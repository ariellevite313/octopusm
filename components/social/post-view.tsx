"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, MoreHorizontal } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import type { FeedPost } from "@/lib/social/posts";
import { PostCard } from "./post-card";
import { ThreadReplies } from "./thread-replies";
import { SupportersSheet } from "./supporters-sheet";
import { ShareSheet, POST_PERKS } from "@/components/shared/share-sheet";
import { Mirage } from "@/components/shared/mirage";

/** Page d'un post façon Threads : « Thread » et le nombre de vues en haut, le post, puis les réponses. */
export function PostView({ id }: { id: string }) {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [post, setPost] = useState<FeedPost | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");
  const [activity, setActivity] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let off = false;
    fetch(`/api/posts/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!off) { setPost(j.post); setState("ok"); } })
      .catch(() => { if (!off) setState("missing"); });
    return () => { off = true; };
  }, [id, isAuthenticated]);

  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));
  const views = post?.view_count ?? 0;

  return (
    <div className="mx-auto max-w-xl pb-6 md:pb-0 lg:border-x lg:border-border">
      <div className="sticky top-16 z-10 flex items-center gap-4 border-b border-border bg-background/95 px-4 py-2.5 backdrop-blur lg:top-0">
        <button onClick={back} aria-label={tr("Back")} className="flex size-9 shrink-0 items-center justify-center"><ArrowLeft className="size-6" /></button>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="text-[20px] font-bold">{tr("Thread")}</h1>
          {post && <p className="num text-[13px] text-muted-foreground">{tr("{n} views", { n: views.toLocaleString() })}</p>}
        </div>
        {post && (
          <button onClick={() => setSharing(true)} aria-label={tr("More")} className="flex size-10 items-center justify-center rounded-full border-2 border-foreground">
            <MoreHorizontal className="size-5" strokeWidth={2.4} />
          </button>
        )}
      </div>
      {state === "loading" && <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>}
      {state === "missing" && <p className="py-16 text-center text-sm text-muted-foreground">{tr("This post is not available.")}</p>}
      {state === "ok" && post && (
        <>
          <PostCard post={post} detail onRemoved={() => setState("missing")} />
          <ThreadReplies post={post} onCount={() => {}} onActivity={() => setActivity(true)} />
          {activity && <SupportersSheet postId={post.id} initialTab="likes" onClose={() => setActivity(false)} />}
          <ShareSheet open={sharing} onClose={() => setSharing(false)} images={[`/post/${post.id}/opengraph-image`]} url={`/post/${post.id}`}
            text={(post.body || "").replace(/\s+/g, " ").trim().slice(0, 120) || tr("Post on OMdotfun")} perks={POST_PERKS} feed={false} />
        </>
      )}
    </div>
  );
}
