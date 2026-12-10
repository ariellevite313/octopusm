"use client";
/** Un seul « Leaderboard » : on choisit ici entre créateurs (launchpad), prédictions et squads. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart2, Flag, Rocket } from "lucide-react";
import { useT } from "@/lib/i18n";

const ITEMS = [
  { href: "/leaderboard/launchpad", label: "Creators", icon: Rocket, on: (p: string) => p === "/leaderboard" || p.startsWith("/leaderboard/launchpad") },
  { href: "/leaderboard/predictions", label: "Predictions", icon: BarChart2, on: (p: string) => p.startsWith("/leaderboard/predictions") },
  { href: "/squads", label: "Squads", icon: Flag, on: (p: string) => p.startsWith("/squads") },
];

export function LeaderboardSwitch() {
  const { tr } = useT();
  const p = usePathname();
  if (p.startsWith("/leaderboard/referrals")) return null;
  return (
    <div className="sticky top-16 z-20 border-b border-border bg-background/95 px-4 py-2.5 backdrop-blur lg:top-0">
      <div className="mx-auto flex max-w-xl gap-1 rounded-2xl bg-muted/60 p-1">
        {ITEMS.map(({ href, label, icon: Icon, on }) => (
          <Link key={href} href={href} className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl text-[13.5px] font-bold transition-colors ${on(p) ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
            <Icon className="size-4" />{tr(label)}
          </Link>
        ))}
      </div>
    </div>
  );
}
