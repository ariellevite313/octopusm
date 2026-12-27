"use client";
/**
 * Visionneuse plein écran des images d'un post (comme sur X) : les images glissent de côté,
 * un appui masque ou montre les infos, glisser vers le bas ferme. En bas : auteur, texte, actions et réponse.
 */
import { thumb } from "@/lib/thumb";
import { Star } from "lucide-react";
import { isSavableSticker, saveSticker } from "@/components/social/sticker-save";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useT } from "@/lib/i18n";

export function MediaViewer({ images, start, onClose, author, text, actions, replyHref }: {
  images: string[]; start: number; onClose: () => void;
  author: { wallet: string; name: string; avatar: string | null };
  text: string | null; actions: React.ReactNode; replyHref: string;
}) {
  const { tr } = useT();
  const strip = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(start);
  const [ui, setUi] = useState(true);
  const [dy, setDy] = useState(0);
  const g = useRef<{ x: number; y: number; v: boolean | null } | null>(null);

  useEffect(() => {
    const el = strip.current;
    if (el) el.scrollLeft = start * el.clientWidth;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", esc);
    return () => { document.documentElement.style.overflow = prev; window.removeEventListener("keydown", esc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (d: number) => { const el = strip.current; if (el) el.scrollTo({ left: Math.max(0, Math.min(images.length - 1, Math.round(el.scrollLeft / el.clientWidth) + d)) * el.clientWidth, behavior: "smooth" }); };

  const onStart = (e: React.TouchEvent) => { g.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, v: null }; };
  const onMove = (e: React.TouchEvent) => {
    const s = g.current; if (!s) return;
    const mx = e.touches[0].clientX - s.x, my = e.touches[0].clientY - s.y;
    if (s.v === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.v = Math.abs(my) > Math.abs(mx);
    if (s.v) setDy(my);
  };
  const onEnd = () => { const s = g.current; g.current = null; if (s?.v && Math.abs(dy) > 110) { onClose(); return; } setDy(0); };

  return createPortal(
    <div className="fixed inset-0 z-[150] flex flex-col bg-black text-white" style={{ backgroundColor: `rgba(0,0,0,${1 - Math.min(0.6, Math.abs(dy) / 400)})` }} role="dialog" aria-modal="true" data-hscroll
      onClick={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
      {/* Haut : retour et compteur */}
      <div className={`absolute inset-x-0 top-0 z-10 flex items-center justify-between px-3 pt-[calc(env(safe-area-inset-top)+10px)] transition-opacity ${ui ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <button onClick={onClose} aria-label={tr("Back")} className="flex size-10 items-center justify-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20"><ArrowLeft className="size-5" /></button>
        {images.length > 1 && <span className="num rounded-full bg-white/10 px-3 py-1 text-[13px] font-semibold backdrop-blur">{i + 1} / {images.length}</span>}
        {/* Sticker ou GIF : l'ajouter à ses favoris */}
        {isSavableSticker(images[i] ?? "") ? <button onClick={() => void saveSticker(images[i], tr)} aria-label={tr("Add to favorite stickers")} className="flex size-10 items-center justify-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20"><Star className="size-5" /></button> : <span className="size-10" />}
      </div>

      {/* Images qui glissent de côté */}
      <div ref={strip} onScroll={(e) => { const el = e.currentTarget; setI(Math.round(el.scrollLeft / el.clientWidth)); }}
        onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onClick={() => setUi((v) => !v)}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: dy ? "none" : "transform 200ms ease-out" }}>
        {images.map((u) => (
          <div key={u} className="flex h-full w-full shrink-0 snap-center items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt="" className="max-h-full max-w-full select-none object-contain" draggable={false} />
          </div>
        ))}
      </div>
      {images.length > 1 && (
        <>
          <button onClick={() => go(-1)} aria-label={tr("Previous")} className={`absolute left-3 top-1/2 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-2xl md:flex ${i === 0 ? "invisible" : ""}`}>‹</button>
          <button onClick={() => go(1)} aria-label={tr("Next")} className={`absolute right-3 top-1/2 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-2xl md:flex ${i === images.length - 1 ? "invisible" : ""}`}>›</button>
        </>
      )}

      {/* Bas : auteur, texte, actions, réponse */}
      <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-10 transition-opacity ${ui ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <Link href={`/profile/${author.wallet}`} onClick={onClose} className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {author.avatar ? <img src={thumb(author.avatar, 32)} alt="" className="size-8 rounded-full object-cover" /> : <span className="flex size-8 items-center justify-center rounded-full bg-white/15 text-[13px] font-bold">{author.name.slice(0, 1).toUpperCase()}</span>}
          <span className="truncate text-[15px] font-bold">{author.name}</span>
        </Link>
        {text && <p className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-white/90">{text}</p>}
        <div className="mt-2 flex flex-nowrap items-center gap-5 [&_*]:!text-white/90">{actions}</div>
        <Link href={replyHref} onClick={onClose} className="mt-3 flex h-11 items-center rounded-full bg-white/10 px-4 text-[15px] text-white/60">{tr("Post your reply")}</Link>
      </div>
    </div>,
    document.body,
  );
}
