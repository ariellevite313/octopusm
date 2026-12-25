"use client";
/**
 * Mise en page ordinateur façon X : menu à gauche, colonne centrale, puis colonnes de droite
 * (recherche, tendances, comptes à suivre, tokens en tendance), sans grand vide sur les côtés.
 * Les pages larges (Terminal, prédictions, tokens, admin…) gardent toute la largeur.
 */
import { usePathname } from "next/navigation";
import { FeedRightRail } from "@/components/social/feed-right-rail";
import { GamingRails } from "@/components/gaming/gaming-side";
import { FeedTokens } from "@/components/social/feed-tokens";

const COLUMN = [
  "/", "/feed",
  "/discover", "/gaming", "/communities", "/c/", "/squads", "/packs", "/support", "/studio", "/ambassadors", "/profile/", "/post/",
  "/notifications", "/messages", "/bookmarks", "/settings", "/agents", "/developers", "/faq", "/guide", "/policy", "/privacy", "/article",
  "/activity", "/hackathon", "/leaderboard", "/archive", "/a/", "/share/",
];
export const isColumnRoute = (p: string) => p === "/" || COLUMN.some((c) => c !== "/" && (c.endsWith("/") ? p.startsWith(c) : p === c || p.startsWith(c + "/")));

export function MainShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (!isColumnRoute(pathname)) return <main className="flex-1 pb-28 md:pb-0">{children}</main>;
  return (
    <div className="flex flex-1">
      <main className="min-h-screen w-full min-w-0 flex-1 pb-28 md:pb-0 lg:border-r lg:border-border xl:w-[600px] xl:flex-none 2xl:w-[700px]">{children}</main>
      {/* Gaming : ses propres colonnes (jeux et $AURA), pas les tendances du fil */}
      {pathname === "/gaming" ? <GamingRails /> : (
        <>
          <FeedRightRail />
          <aside className="sticky top-0 hidden h-screen min-w-0 flex-1 overflow-y-auto scrollbar-none py-3 pl-5 pr-4 xl:block">
            <FeedTokens />
          </aside>
        </>
      )}
    </div>
  );
}

/** Pied de page : pas sur ordinateur pour les pages en colonne (les liens sont dans la colonne de droite) */
export function FooterSlot({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <div className={`hidden md:block ${isColumnRoute(pathname) ? "xl:hidden" : ""}`}>{children}</div>;
}
