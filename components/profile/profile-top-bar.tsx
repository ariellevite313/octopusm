"use client";
/**
 * Téléphone : sur un profil, la barre du haut du site disparaît (comme sur X). La bannière monte jusqu'en haut,
 * avec retour et recherche posés dessus. En descendant, une barre compacte apparaît (bannière floutée, nom, nombre de posts).
 */
import { useEffect, useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useSafeBack } from "@/hooks/use-safe-back";

const btn = "flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 active:scale-95";

export function ProfileTopBar({ name, posts, banner }: { name: string; posts: number; banner: string | null }) {
  const { tr } = useT();
  const back = useSafeBack("/");
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const on = () => setCompact(window.scrollY > 170);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <>
      {/* Barre compacte en défilant (comme sur X) */}
      <div aria-hidden={!compact} className={`fixed inset-x-0 top-0 z-40 overflow-hidden transition-opacity duration-200 lg:hidden ${compact ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <div className="absolute inset-0 scale-110 bg-muted bg-cover bg-center blur-[6px]" style={banner ? { backgroundImage: `url(${banner})` } : undefined} />
        <div className="absolute inset-0 bg-black/45" />
        <div className="relative flex items-center gap-3 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] text-white">
          <button type="button" onClick={back} aria-label={tr("Back")} className={btn}><ArrowLeft className="size-5" /></button>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[17px] font-bold">{name}</span>
            <span className="num block text-[13px] text-white/75">{tr("{n} posts", { n: posts.toLocaleString("en-US") })}</span>
          </span>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-search"))} aria-label={tr("Search")} className={btn}><Search className="size-5" /></button>
        </div>
      </div>
      <button type="button" onClick={back} aria-label={tr("Back")} className={`${btn} absolute left-3 top-[calc(env(safe-area-inset-top)+12px)] z-20 lg:hidden`}>
        <ArrowLeft className="size-5" />
      </button>
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-search"))} aria-label={tr("Search")}
        className={`${btn} absolute right-[60px] top-[calc(env(safe-area-inset-top)+12px)] z-20 lg:hidden`}>
        <Search className="size-5" />
      </button>
    </>
  );
}
