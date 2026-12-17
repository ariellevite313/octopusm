"use client";
/** Un seul « Leaderboard » : on choisit ici entre traders, créateurs (launchpad), prédictions et squads. */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";
import { useSwipe } from "@/lib/use-swipe";
import { useT } from "@/lib/i18n";

const ITEMS = [
  { href: "/leaderboard", label: "Traders", on: (p: string) => p === "/leaderboard" },
  { href: "/leaderboard/launchpad", label: "Creators", on: (p: string) => p.startsWith("/leaderboard/launchpad") },
  { href: "/leaderboard/predictions", label: "Predictions", on: (p: string) => p.startsWith("/leaderboard/predictions") },
  { href: "/squads", label: "Squads", on: (p: string) => p.startsWith("/squads") },
];

export function LeaderboardSwitch() {
  const { tr } = useT();
  const p = usePathname();
  const router = useRouter();
  // Glisser de gauche à droite pour passer d'une section à l'autre
  const idx = ITEMS.findIndex((it) => it.on(p));
  const swipe = useCallback((d: 1 | -1) => { const n = ITEMS[idx + d]; if (idx >= 0 && n) router.push(n.href); }, [idx, router]);
  useSwipe(swipe, idx >= 0);
  if (p.startsWith("/leaderboard/referrals")) return null;
  return (
    <div className="sticky top-0 z-20 pt-[calc(env(safe-area-inset-top)+10px)] lg:pt-2.5 border-b border-border bg-background/95 px-4 py-2.5 backdrop-blur lg:top-0">
      <div className="mx-auto flex max-w-xl gap-1 touch-pan-x overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-2xl bg-muted/60 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-hscroll>
        {ITEMS.map(({ href, label, on }) => (
          <Link key={href} href={href} className={`flex h-9 shrink-0 grow items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-bold transition-colors ${on(p) ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
            {tr(label)}
          </Link>
        ))}
      </div>
    </div>
  );
}
