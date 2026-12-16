"use client";

/** Aperçu d'un lien comme sur X : grande image avec le nom du site posé dessus, ou une ligne compacte sans image. Un clic ouvre le lien. */
import { useEffect, useState } from "react";
import { Link2 } from "lucide-react";
import type { LinkPreview } from "@/lib/link-preview";

export function LinkCard({ url }: { url: string }) {
  const [p, setP] = useState<LinkPreview | null>(null);
  const [badImg, setBadImg] = useState(false);
  useEffect(() => {
    let off = false;
    fetch(`/api/link-preview?url=${encodeURIComponent(url)}`).then((r) => r.json()).then((j) => { if (!off) setP(j.preview ?? null); }).catch(() => {});
    return () => { off = true; };
  }, [url]);
  if (!p) return null;
  const img = p.image && !badImg ? p.image : null;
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
