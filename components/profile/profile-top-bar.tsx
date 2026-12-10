"use client";
/**
 * Téléphone : sur un profil, la barre du haut du site disparaît (comme sur X). La bannière monte jusqu'en haut,
 * avec retour et recherche posés dessus.
 */
import { ArrowLeft, Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useSafeBack } from "@/hooks/use-safe-back";

const btn = "flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 active:scale-95";

export function ProfileTopBar() {
  const { tr } = useT();
  const back = useSafeBack("/");
  return (
    <>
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
