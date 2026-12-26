"use client";

/** Page Gaming (maquette validée), dans le style du Store : image à la une, en vedette, recommandés, populaires. */
import { useState } from "react";
import { Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";
import { byPlays, isNew, type Game } from "@/lib/games";
import { Mirage } from "@/components/shared/mirage";
import { Cover, PlayButton, useGames } from "@/components/gaming/game-bits";
import { AuraChart, AuraTrade, NextGames, useWide } from "@/components/gaming/gaming-side";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h2 className="mb-3 text-[20px] font-bold text-foreground sm:text-[22px]">{title}</h2>{children}</section>;
}

export function Gaming() {
  const { tr, lang } = useT();
  const wide = useWide();
  const [q, setQ] = useState("");
  const { data, isError, refetch } = useGames();

  const all = data ?? [];
  const top = all.find((g) => g.place === "top");
  const games = all.filter((g) => g.place === "main" && g.status === "live");
  const word = q.trim().toLowerCase();
  const found = all.filter((g) => g.place !== "top" && `${g.name} ${tr(g.name)} ${tr(g.category)} ${tr(g.description)}`.toLowerCase().includes(word));
  const meta = (g: Game, plays = false) => [isNew(g) && g.status === "live" ? tr("New game") : null, g.category ? tr(g.category) : null, tr("Free"), plays && g.plays === 1 ? tr("1 play") : plays && g.plays ? tr("{n} plays", { n: g.plays.toLocaleString(LOCALES[lang]) }) : null].filter(Boolean).join(" · ");

  const list = (l: Game[]) => (
    <ul className="space-y-1">
      {l.map((g) => (
        <li key={g.id} className="flex items-center gap-3.5 py-2">
          <Cover g={g} className="h-auto w-[96px] shrink-0 rounded-xl sm:w-[120px]" />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[15px] font-semibold leading-tight text-foreground">{tr(g.name)}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{meta(g, true)}</p>
          </div>
          <PlayButton g={g} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-7 sm:space-y-9">
      <h1 className="sr-only">OM Gaming</h1>
      <label className="flex h-12 items-center gap-2.5 rounded-full bg-muted px-4">
        <Search className="size-5 shrink-0 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value.slice(0, 40))} placeholder={tr("Search a game")} aria-label={tr("Search a game")}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-muted-foreground" />
      </label>

      {isError ? (
        <div className="py-12 text-center">
          <p className="text-[15px] text-muted-foreground">{tr("Could not load the games, try again")}</p>
          <button onClick={() => void refetch()} className="mt-4 rounded-full bg-foreground px-5 py-2.5 text-[14px] font-bold text-background">{tr("Try again")}</button>
        </div>
      ) : !data ? <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div> : word ? (
        <Section title={tr("Results")}>{found.length ? list(found) : <p className="py-8 text-center text-[15px] text-muted-foreground">{tr("No game found")}</p>}</Section>
      ) : (
        <>
          {top && (
            <section className="-mx-4 sm:mx-0">
              <Cover g={top} className="h-auto w-full sm:rounded-[28px]" />
              <div className="flex items-center gap-3 px-4 pt-3 sm:px-1">
                <div className="min-w-0 flex-1">
                  <p className="text-[18px] font-bold leading-tight text-foreground">{tr(top.name)}</p>
                  <p className="text-[13px] text-muted-foreground">{meta(top)}</p>
                </div>
                <PlayButton g={top} className="px-6 py-2.5" />
              </div>
            </section>
          )}

          {games.length > 0 && (
            <>
              <Section title={tr("Featured games")}>
                <div className="-mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 scrollbar-none px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
                  {games.slice(0, 6).map((g) => (
                    <div key={g.id} className="w-fit shrink-0 snap-start">
                      <Cover g={g} className="h-[116px] w-auto min-w-[110px] max-w-none rounded-[18px]" />
                      {/* w-0 min-w-full : le texte suit la largeur de l'image, jamais l'inverse */}
                      <p className="mt-2 w-0 min-w-full truncate text-[15px] font-semibold text-foreground">{tr(g.name)}</p>
                      <p className="w-0 min-w-full truncate text-[13px] text-muted-foreground">{meta(g)}</p>
                      <PlayButton g={g} className="mt-2.5" />
                    </div>
                  ))}
                </div>
              </Section>

              <Section title={tr("Recommended games")}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[...games].reverse().map((g) => (
                    <div key={g.id} className="flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-border bg-card">
                      <Cover g={g} className="h-auto w-full" />
                      <div className="flex flex-1 items-center gap-3 p-3.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold text-foreground">{tr(g.name)}</p>
                          <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{tr(g.description)}</p>
                        </div>
                        <PlayButton g={g} />
                      </div>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title={tr("Popular")}>{list(byPlays(games).slice(0, 10))}</Section>
            </>
          )}

          {/* Sur ordinateur, ces blocs sont dans les colonnes de droite */}
          {wide === false && <div className="space-y-8"><AuraChart /><AuraTrade /><NextGames /></div>}
        </>
      )}
      <p className="text-center text-[13px] leading-relaxed text-muted-foreground">{tr("In partnership with Sefaco. The games open on sefaco.xyz.")}</p>
    </div>
  );
}
