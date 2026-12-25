"use client";

/** Page Gaming (maquette validée), dans le style du Store : image à la une, en vedette, recommandés, populaires. */
import { useEffect, useState } from "react";
import { Play, Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";
import { byPlays, FEATURED, GAMES, type Game } from "@/lib/games";

/** Le jeu s'ouvre dans un nouvel onglet ; le comptage part à côté et ne bloque rien. */
const count = (id: string) => { void fetch("/api/games", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {}); };

function PlayButton({ g, className = "" }: { g: { id: string; name: string; url: string }; className?: string }) {
  const { tr } = useT();
  return (
    <a href={g.url} target="_blank" rel="noopener noreferrer" onClick={() => count(g.id)} aria-label={`${tr("Play now")} · ${tr(g.name)}`}
      className={`flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-[14px] font-bold text-background transition-opacity hover:opacity-90 ${className}`}>
      <Play className="size-3.5" fill="currentColor" />{tr("Play now")}
    </a>
  );
}

function Cover({ g, className = "" }: { g: Game; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={g.image} alt="" loading="lazy" className={`aspect-[2/1] w-full bg-muted object-cover ${className}`} />;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h2 className="mb-3 text-[20px] font-bold text-foreground sm:text-[22px]">{title}</h2>{children}</section>;
}

export function Gaming() {
  const { tr, lang } = useT();
  const [q, setQ] = useState("");
  const [plays, setPlays] = useState<Record<string, number>>({});
  useEffect(() => { fetch("/api/games").then((r) => r.json()).then((j) => setPlays(j.plays ?? {})).catch(() => { /* la page marche sans les compteurs */ }); }, []);

  const word = q.trim().toLowerCase();
  const found = GAMES.filter((g) => `${g.name} ${tr(g.name)} ${tr(g.category)} ${tr(g.text)}`.toLowerCase().includes(word));
  const meta = (g: Game) => [tr(g.category), tr("Free"), plays[g.id] ? tr("{n} plays", { n: plays[g.id].toLocaleString(LOCALES[lang]) }) : null].filter(Boolean).join(" · ");

  const list = (games: readonly Game[]) => (
    <ul className="space-y-1">
      {games.map((g) => (
        <li key={g.id} className="flex items-center gap-3.5 py-2">
          <Cover g={g} className="!w-[96px] shrink-0 rounded-xl sm:!w-[120px]" />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[15px] font-semibold leading-tight text-foreground">{tr(g.name)}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{meta(g)}</p>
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

      {word ? (
        <Section title={tr("Results")}>{found.length ? list(found) : <p className="py-8 text-center text-[15px] text-muted-foreground">{tr("No game found")}</p>}</Section>
      ) : (
        <>
          <section className="-mx-4 sm:mx-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={FEATURED.image} alt="Aura City, OM × Sefaco" width={1080} height={607} className="aspect-video w-full bg-muted object-cover sm:rounded-[28px]" />
            <div className="flex items-center gap-3 px-4 pt-3 sm:px-1">
              <div className="min-w-0 flex-1">
                <p className="text-[18px] font-bold leading-tight text-foreground">{FEATURED.name}</p>
                <p className="text-[13px] text-muted-foreground">3D · {tr("Free")}</p>
              </div>
              <PlayButton g={FEATURED} className="px-6 py-2.5" />
            </div>
          </section>

          <Section title={tr("Featured games")}>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 scrollbar-none px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
              {GAMES.map((g) => (
                <div key={g.id} className="w-[220px] shrink-0 snap-start">
                  <Cover g={g} className="rounded-[18px]" />
                  <p className="mt-2 truncate text-[15px] font-semibold text-foreground">{tr(g.name)}</p>
                  <p className="text-[13px] text-muted-foreground">{tr(g.category)} · {tr("Free")}</p>
                  <PlayButton g={g} className="mt-2.5" />
                </div>
              ))}
            </div>
          </Section>

          <Section title={tr("Recommended games")}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[...GAMES].reverse().map((g) => (
                <div key={g.id} className="flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-border bg-card">
                  <Cover g={g} />
                  <div className="flex flex-1 items-center gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-foreground">{tr(g.name)}</p>
                      <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{tr(g.text)}</p>
                    </div>
                    <PlayButton g={g} />
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title={tr("Popular")}>{list(byPlays(plays))}</Section>
        </>
      )}
      <p className="text-center text-[13px] leading-relaxed text-muted-foreground">{tr("In partnership with Sefaco. The games open on sefaco.xyz.")}</p>
    </div>
  );
}
