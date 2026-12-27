"use client";

import { thumb } from "@/lib/thumb";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { avatarOr } from "@/lib/default-avatar";
import { OctoBadge } from "@/components/leaderboard/octo-tier-badge";
import type { QuotedPost } from "@/lib/social/posts";

/** Âge court comme sur X : 5m, 3h, 2j, puis la date */
function age(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return `${Math.max(1, Math.floor(s))}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Post cité, comme sur X : cadre arrondi, petite photo, nom, @pseudo · âge, texte, puis l'image jusqu'aux bords du cadre. */
export function QuotedCard({ q, link = true }: { q: QuotedPost; link?: boolean }) {
  const { tr } = useT();
  const name = q.author_name ?? shortAddress(q.author);
  const body = (
    <>
      <div className="px-3 pt-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-[15px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb(avatarOr(q.author_avatar), 20)} alt="" className="size-5 shrink-0 rounded-full object-cover" />
          <span className="truncate font-bold text-foreground">{name}</span>
          <OctoBadge totalOcto={q.author_octo ?? 0} size={14} wallet={q.author} />
          {q.author_username && <span className="min-w-0 truncate text-muted-foreground">@{q.author_username}</span>}
          <span className="shrink-0 text-muted-foreground">· {age(q.created_at)}</span>
        </div>
        {q.body && <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground">{q.body}</p>}
        {!q.body && !q.images[0] && <p className="mt-1 text-sm text-muted-foreground">{tr("Post")}</p>}
      </div>
      {q.images[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.images[0]} alt="" loading="lazy" className="mt-2.5 block max-h-[300px] w-full border-t border-border/60 object-cover" />
      ) : <div className="h-2.5" />}
    </>
  );
  const cls = "block overflow-hidden rounded-2xl border border-border";
  return link ? <Link href={`/post/${q.id}`} onClick={(e) => e.stopPropagation()} className={`${cls} transition-colors hover:bg-muted/40`}>{body}</Link> : <div className={cls}>{body}</div>;
}
