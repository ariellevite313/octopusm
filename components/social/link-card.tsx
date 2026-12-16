"use client";

/**
 * Aperçu d'un lien.
 * - « post » (fil) : comme sur X, grande image avec le titre posé dessus, ou une ligne compacte sans image.
 * - « bubble » (messages, groupes, commentaires) : comme Telegram, image, titre en gras, description, puis le site.
 * Les posts X passent par /api/x-embed (auteur, texte, média) ; les autres liens par /api/link-preview.
 */
import { useEffect, useState } from "react";
import { Link2 } from "lucide-react";
import type { LinkPreview } from "@/lib/link-preview";
import { extractXStatus } from "@/lib/social/rich";

const memo = new Map<string, Promise<LinkPreview | null>>();

function load(url: string): Promise<LinkPreview | null> {
  const hit = memo.get(url);
  if (hit) return hit;
  const xs = extractXStatus(url);
  const p: Promise<LinkPreview | null> = xs
    ? fetch(`/api/x-embed?handle=${encodeURIComponent(xs.handle)}&id=${xs.id}`).then((r) => r.json()).then((j) => ({
        url, host: "x.com", site: "X",
        title: `${j?.author ?? xs.handle} (@${xs.handle}) ${"on X"}`,
        description: j?.text ?? j?.article?.title ?? null,
        image: j?.media?.url ?? null,
      })).catch(() => null)
    : fetch(`/api/link-preview?url=${encodeURIComponent(url)}`).then((r) => r.json()).then((j) => j.preview ?? null).catch(() => null);
  memo.set(url, p);
  return p;
}

export function LinkCard({ url, variant = "post", mine = false }: { url: string; variant?: "post" | "bubble"; mine?: boolean }) {
  const [p, setP] = useState<LinkPreview | null>(null);
  const [badImg, setBadImg] = useState(false);
  useEffect(() => {
    let off = false;
    void load(url).then((v) => { if (!off) setP(v); });
    return () => { off = true; };
  }, [url]);
  if (!p) return null;
  const img = p.image && !badImg ? p.image : null;

  if (variant === "bubble") return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className={`mt-1.5 block overflow-hidden rounded-xl ${mine ? "bg-white/10" : "bg-muted/60"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {img && <img src={img} alt="" loading="lazy" onError={() => setBadImg(true)} className="max-h-[280px] w-full object-cover" />}
      <span className="block px-3 pb-2.5 pt-2">
        {p.title && <span className="line-clamp-2 text-[15px] font-bold leading-snug">{p.title}</span>}
        {p.description && <span className={`mt-1 line-clamp-4 text-[14px] leading-snug ${mine ? "text-white/75" : "text-muted-foreground"}`}>{p.description}</span>}
        <span className={`mt-1.5 flex items-center gap-1.5 text-[13.5px] ${mine ? "text-white/80" : "text-muted-foreground"}`}><Link2 className="size-4" />{p.host}</span>
      </span>
    </a>
  );

  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className="mt-2.5 block overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:bg-muted/50">
      {img ? (
        <span className="relative block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt="" loading="lazy" onError={() => setBadImg(true)} className="aspect-[1.91/1] w-full bg-muted object-cover" />
          {p.title && <span className="absolute bottom-2 left-2 max-w-[calc(100%-16px)] truncate rounded-md bg-black/70 px-1.5 py-0.5 text-[13px] text-white">{p.title}</span>}
        </span>
      ) : (
        <span className="flex items-center gap-3 p-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"><Link2 className="size-5" /></span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] text-muted-foreground">{p.site ?? p.host}</span>
            {p.title && <span className="block truncate text-[15px] font-semibold text-foreground">{p.title}</span>}
            {p.description && <span className="line-clamp-2 text-[13.5px] text-muted-foreground">{p.description}</span>}
          </span>
        </span>
      )}
      {img && <span className="block truncate px-3 py-2 text-[13px] text-muted-foreground">{p.site ? `${p.site} · ` : ""}{p.host}</span>}
    </a>
  );
}
