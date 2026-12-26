"use client";

/** Page Gaming : la bannière Aura City, puis les jeux de sefaco.xyz, tels quels, dans l'ordre choisi par l'admin. */
import { useState } from "react";
import { Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";
import { isNew, type Game } from "@/lib/games";
import { Mirage } from "@/components/shared/mirage";
import { AURA_BANNER, AuraBanner } from "@/components/gaming/aura-banner";
import { PlayButton, useGames } from "@/components/gaming/game-bits";
import { GameReviews } from "@/components/gaming/game-reviews";
import { BuyAura, useWide } from "@/components/gaming/gaming-side";

/** Le cadre prend la forme de l'image : couchée (YouTube) sur deux colonnes, droite (TikTok) ou carrée sur une seule */
function GameCard({ g, meta }: { g: Game; meta: string }) {
  const { tr } = useT();
  const [tall, setTall] = useState(false);
  const size = (i: HTMLImageElement | null) => { if (i?.naturalWidth) setTall(i.naturalWidth < i.naturalHeight * 1.2); };
  return (
    <article className={`flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-border bg-card ${tall ? "col-span-1" : "col-span-2"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {g.image && <img ref={size} src={g.image} alt="" onLoad={(e) => size(e.currentTarget)} className="h-auto w-full bg-muted" />}
      <div className={`flex flex-1 gap-3 p-3.5 ${tall ? "flex-col" : "items-center"}`}>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-tight text-foreground">{tr(g.name)}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{meta}</p>
          {g.description && <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{tr(g.description)}</p>}
        </div>
        <PlayButton g={g} />
      </div>
    </article>
  );
}

export function Gaming() {
  const { tr, lang } = useT();
  const wide = useWide();
  const [q, setQ] = useState("");
  const { data, isError, refetch } = useGames();

  const all = data ?? [];
  const top = all.find((g) => g.place === "top");
  const word = q.trim().toLowerCase();
  const games = all.filter((g) => g.place !== "top" && (!word || `${g.name} ${tr(g.name)} ${tr(g.category)} ${tr(g.description)}`.toLowerCase().includes(word)));
  const meta = (g: Game) => [
    isNew(g) && g.status === "live" ? tr("New game") : null, g.category ? tr(g.category) : null, tr("Free"),
    g.plays === 1 ? tr("1 play") : g.plays ? tr("{n} plays", { n: g.plays.toLocaleString(LOCALES[lang]) }) : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="space-y-6">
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
      ) : !data ? <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div> : (
        <>
          {top && !word && (
            <section className="-mx-4 sm:mx-0">
              {top.image === AURA_BANNER ? <AuraBanner className="sm:rounded-[28px]" />
                // eslint-disable-next-line @next/next/no-img-element
                : top.image && <img src={top.image} alt="" className="h-auto w-full bg-muted sm:rounded-[28px]" />}
              <div className="flex items-center gap-3 px-4 pt-3 sm:px-1">
                <div className="min-w-0 flex-1">
                  <h2 className="text-[18px] font-bold leading-tight text-foreground">{tr(top.name)}</h2>
                  <p className="text-[13px] text-muted-foreground">{meta(top)}</p>
                </div>
                <PlayButton g={top} className="px-6 py-2.5" />
              </div>
            </section>
          )}
          {/* Sur ordinateur, la recharge est dans la colonne de droite */}
          {wide === false && !word && <BuyAura />}
          {games.length > 0
            ? <div className="grid grid-flow-dense grid-cols-2 items-start gap-4 sm:grid-cols-4">{games.map((g) => <GameCard key={g.id} g={g} meta={meta(g)} />)}</div>
            : <p className="py-8 text-center text-[15px] text-muted-foreground">{tr("No game found")}</p>}
        </>
      )}
      {/* Sur ordinateur, les avis sont sous la recharge */}
      {wide === false && !word && !!data && <GameReviews />}
      <p className="text-center text-[13px] leading-relaxed text-muted-foreground">{tr("In partnership with Sefaco. The games open on sefaco.xyz.")}</p>
    </div>
  );
}
