"use client";

/** Profil : le post épinglé (le propriétaire peut le désépingler). */
import { useState } from "react";
import Link from "next/link";
import { Pin, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useIsMine } from "@/components/profile/profile-social";

export type PinnedPost = { id: string; text: string; at: string; image: string | null };

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export function ProfilePinnedPost({ post, wallet }: { post: PinnedPost; wallet: string }) {
  const { tr } = useT();
  const mine = useIsMine(wallet);
  const [gone, setGone] = useState(false);
  if (gone) return null;
  async function unpin() {
    const r = await fetch("/api/profile/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postId: null }) });
    if (r.ok) setGone(true);
  }
  return (
    <div className="relative mt-4 rounded-[22px] bg-muted/60 p-4">
      <div className="mb-2 flex items-center justify-between text-[13px] font-semibold text-muted-foreground">
        <span className="flex items-center gap-1.5"><Pin className="size-3.5" />{tr("Pinned post")}</span>
        <span className="flex items-center gap-2">{ago(post.at)}{mine && <button onClick={unpin} aria-label={tr("Unpin")} className="flex size-7 items-center justify-center rounded-full hover:bg-muted"><X className="size-4" /></button>}</span>
      </div>
      <Link href={`/post/${post.id}`} className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {post.image && <img src={post.image} alt="" className="size-14 shrink-0 rounded-xl object-cover" />}
        <p className="line-clamp-2 text-[15px] leading-snug text-foreground">{post.text}</p>
      </Link>
    </div>
  );
}
