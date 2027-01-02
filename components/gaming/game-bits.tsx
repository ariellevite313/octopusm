"use client";

/** Pièces communes de la page Gaming. */
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useT } from "@/lib/i18n";
import { gameUrl, type Game } from "@/lib/games";

export function useGames() {
  return useQuery({
    queryKey: ["games"], staleTime: 15_000, refetchInterval: 30_000, refetchOnWindowFocus: true, // un nouveau jeu de Sefaco apparaît sans recharger la page
    queryFn: async () => { const r = await fetch("/api/games", { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j.games as Game[]; },
  });
}

/** Le jeu s'ouvre dans un nouvel onglet ; le comptage part à côté et ne bloque rien. */
export const count = (id: string) => { void fetch("/api/games", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {}); };

export function PlayButton({ g, className = "" }: { g: Game; className?: string }) {
  const { tr } = useT();
  if (g.status !== "live" || !gameUrl(g.url)) return <span className={`shrink-0 py-2 text-center text-[14px] font-bold text-muted-foreground ${className}`}>{tr("Soon")}</span>;
  return (
    <a href={gameUrl(g.url)!} target="_blank" rel="noopener noreferrer" onClick={() => count(g.id)} aria-label={`${tr("Play now")} · ${tr(g.name)}`}
      className={`flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-[14px] font-bold text-background transition-opacity hover:opacity-90 ${className}`}>
      <Play className="size-3.5" fill="currentColor" />{tr("Play now")}
    </a>
  );
}
