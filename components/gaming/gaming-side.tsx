"use client";

/** À droite de la page Gaming (en bas sur téléphone) : $AURA, prochains jeux, modes de jeu, jeux du Store. */
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppIcon, type AppCard } from "@/components/discover/app-bits";
import { count, Cover, useGames } from "@/components/gaming/game-bits";
import { useAuth } from "@/providers/auth-provider";
import { AURA_COIN, AURA_MINT } from "@/lib/aura";
import { ONLINE_AURA } from "@/lib/games";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";

const h2 = "text-xl font-extrabold tracking-tight";
const row = "-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/50";

export function AuraCard() {
  const { tr, lang } = useT();
  const { walletAddress } = useAuth();
  const { data: s } = useQuery({
    queryKey: ["aura-stats"], staleTime: 60_000, enabled: !!AURA_MINT,
    queryFn: () => fetch(`/api/launchpad/token-stats/${AURA_MINT}`).then((r) => r.json()) as Promise<{ priceUsd?: number | null; marketCap?: number | null; priceChange?: number | null; holders?: number | null }>,
  });
  const solana = !!walletAddress && !walletAddress.startsWith("0x");
  const { data: h } = useQuery({
    queryKey: ["aura-held", walletAddress], staleTime: 60_000, enabled: solana && !!AURA_MINT,
    queryFn: () => fetch(`/api/warren/holding?wallet=${walletAddress}&token=aura`).then((r) => r.json()) as Promise<{ amount: number | null }>,
  });
  if (!AURA_MINT) return null;
  const n = (v: number, d = 0) => v.toLocaleString(LOCALES[lang], { maximumFractionDigits: d });
  const usd = (v: number) => `$${v >= 1 ? n(v) : v.toLocaleString(LOCALES[lang], { maximumSignificantDigits: 3, maximumFractionDigits: 12 })}`;
  const stats: [string, string][] = [];
  if (s?.marketCap) stats.push([tr("Market cap"), usd(s.marketCap)]);
  if (s?.holders) stats.push([tr("Holders"), n(s.holders)]);
  return (
    <section>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={AURA_COIN} alt="" className="size-11 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <h2 className={h2}>$AURA</h2>
          <p className="text-[13px] text-muted-foreground">{tr("The token of the Sefaco games")}</p>
        </div>
        {!!s?.priceUsd && (
          <p className="shrink-0 text-right">
            <span className="num block text-[14px] font-semibold">{usd(s.priceUsd)}</span>
            {s.priceChange != null && <span className={`num block text-[12px] font-semibold ${s.priceChange >= 0 ? "text-up" : "text-down"}`}>{s.priceChange >= 0 ? "+" : ""}{n(s.priceChange, 1)}%</span>}
          </p>
        )}
      </div>
      {stats.map(([a, b]) => <p key={a} className="mt-2 flex justify-between text-[14px]"><span className="text-muted-foreground">{a}</span><b className="num">{b}</b></p>)}
      {solana && h?.amount != null && <p className="mt-2 flex justify-between text-[14px]"><span className="text-muted-foreground">{tr("In your wallet")}</span><b className="num">{n(h.amount)} $AURA</b></p>}
      <p className="mt-3 text-[14px] leading-snug text-muted-foreground">
        {solana && h?.amount != null && h.amount >= ONLINE_AURA
          ? tr("You have enough $AURA to play online in Sefaco 3D.")
          : tr("To play online in Sefaco 3D, the game asks for at least {n} $AURA in your wallet.", { n: n(ONLINE_AURA) })}
      </p>
      <Link href={`/terminal?mint=${AURA_MINT}`} className="mt-3 flex h-11 w-full items-center justify-center rounded-full bg-foreground text-[14px] font-bold text-background transition-opacity hover:opacity-90">{tr("Trade")} $AURA</Link>
    </section>
  );
}

/** Annonces faites par l'admin ; sans annonce, une seule phrase */
export function NextGames() {
  const { tr } = useT();
  const { data } = useGames();
  const soon = (data ?? []).filter((g) => g.status === "soon");
  if (!data) return null;
  return (
    <section>
      <h2 className={h2}>{tr("Coming next")}</h2>
      {soon.length === 0 ? <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{tr("Sefaco is preparing new games. They will appear here.")}</p> : (
        <ul className="mt-2 space-y-3">
          {soon.map((g) => (
            <li key={g.id}>
              {g.image && <Cover g={g} className="aspect-[2/1] w-full rounded-2xl" />}
              <p className="mt-1.5 flex items-baseline justify-between gap-3 text-[15px] font-semibold"><span className="min-w-0 truncate">{tr(g.name)}</span><span className="shrink-0 text-[13px] text-muted-foreground">{tr("Soon")}</span></p>
              {g.description && <p className="text-[13px] leading-snug text-muted-foreground">{tr(g.description)}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function GameModes() {
  const { tr } = useT();
  const modes = (useGames().data ?? []).filter((g) => g.place === "side" && g.status === "live" && g.url);
  if (!modes.length) return null;
  return (
    <section>
      <h2 className={`${h2} mb-1`}>{tr("Game modes")}</h2>
      {modes.map((g) => (
        <a key={g.id} href={g.url!} target="_blank" rel="noopener noreferrer" onClick={() => count(g.id)} className={row}>
          <Cover g={g} className="size-14 shrink-0 rounded-xl" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold">{tr(g.name)}</span>
            <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{tr(g.description)}</span>
          </span>
        </a>
      ))}
    </section>
  );
}

export function StoreGames() {
  const { tr } = useT();
  const { data } = useQuery({ queryKey: ["store-games"], staleTime: 60_000, queryFn: () => fetch("/api/discover/apps?category=gaming&sort=top").then((r) => r.json()).then((j) => (j.apps ?? []) as AppCard[]) });
  return (
    <section>
      <h2 className={h2}>{tr("Games on the OM Store")}</h2>
      {data?.slice(0, 4).map((a) => (
        <Link key={a.id} href={`/discover/${a.id}`} className={row}>
          <AppIcon app={a} className="size-12" />
          <span className="min-w-0"><span className="block truncate text-[15px] font-bold">{a.name}</span><span className="block truncate text-[13px] text-muted-foreground">{a.tagline}</span></span>
        </Link>
      ))}
      {data?.length === 0 && <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{tr("Did you make a game? Show it on the OM Store.")}</p>}
      <Link href="/discover/submit" className="mt-3 flex h-11 w-full items-center justify-center rounded-full border border-border text-[14px] font-bold transition-colors hover:bg-muted">{tr("Add my game")}</Link>
    </section>
  );
}

/** Les deux colonnes de droite sur ordinateur */
export function GamingRails() {
  const { tr } = useT();
  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-[320px] shrink-0 space-y-8 overflow-y-auto scrollbar-none py-4 pl-6 xl:block">
        <AuraCard /><NextGames /><StoreGames />
        <p className="pb-6 text-xs text-muted-foreground">
          <Link href="/policy" className="hover:underline">{tr("ŌM Policy")}</Link> · <Link href="/privacy" className="hover:underline">{tr("Privacy Policy")}</Link> · <Link href="/faq" className="hover:underline">{tr("FAQ")}</Link> · © 2026 OMdotfun
        </p>
      </aside>
      <aside className="sticky top-0 hidden h-screen min-w-0 flex-1 overflow-y-auto scrollbar-none py-4 pl-7 pr-5 xl:block"><GameModes /></aside>
    </>
  );
}
