"use client";

/** À droite de la page Gaming (en bas sur téléphone) : $AURA, prochains jeux, modes de jeu, jeux du Store. */
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppIcon, type AppCard } from "@/components/discover/app-bits";
import { count, Cover, useGames } from "@/components/gaming/game-bits";
import { Mirage } from "@/components/shared/mirage";
import { useAuth } from "@/providers/auth-provider";
import { AURA_COIN, AURA_MINT } from "@/lib/aura";
import { ONLINE_AURA } from "@/lib/games";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";

const load = () => <div className="flex h-full min-h-[120px] items-center justify-center text-muted-foreground"><Mirage className="size-5" /></div>;
const ProChart = dynamic(() => import("@/components/terminal/pro-chart").then((m) => m.ProChart), { ssr: false, loading: load });
const SwapBox = dynamic(() => import("@/components/swap/swap-box").then((m) => m.SwapBox), { ssr: false, loading: load });

const h2 = "text-xl font-extrabold tracking-tight";
const row = "-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/50";

/** Vrai à partir de 1280 px : le graphique et la boîte d'achat ne sont montés qu'une fois (colonne ou bas de page) */
export function useWide(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(m.matches);
    on(); m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/** Nombre de holders sous lequel un détenteur est encore un pionnier */
const PIONEERS = 1000;
type AuraStats = { price: number | null; mcap: number | null; pool: string | null; holders: number | null };

function useAura() {
  const { walletAddress } = useAuth();
  const solana = !!walletAddress && !walletAddress.startsWith("0x");
  const stats = useQuery({
    queryKey: ["aura-stats"], staleTime: 30_000, refetchInterval: 60_000, enabled: !!AURA_MINT,
    queryFn: async (): Promise<AuraStats> => {
      const [a, b] = await Promise.all([
        fetch(`/api/terminal/stats?chain=solana&mint=${AURA_MINT}`).then((r) => r.json()).catch(() => null),
        fetch(`/api/launchpad/token-stats/${AURA_MINT}`).then((r) => r.json()).catch(() => null),
      ]);
      return { price: a?.stats?.price ?? b?.priceUsd ?? null, mcap: a?.stats?.mcap ?? b?.marketCap ?? null, pool: a?.stats?.pool ?? b?.pairAddress ?? null, holders: b?.holders ?? null };
    },
  });
  const held = useQuery({
    queryKey: ["aura-held", walletAddress], staleTime: 30_000, enabled: solana && !!AURA_MINT,
    queryFn: () => fetch(`/api/warren/holding?wallet=${walletAddress}&token=aura`).then((r) => r.json()).then((h) => (h.amount ?? null) as number | null),
  });
  return { stats, held: held.data ?? null };
}

/** $AURA : prix, puis le graphique du Terminal (bougies, indicateurs, plein écran) */
export function AuraChart() {
  const { tr, lang } = useT();
  const { stats, held } = useAura();
  const s = stats.data;
  if (!AURA_MINT) return null;
  const n = (v: number) => v.toLocaleString(LOCALES[lang], { maximumFractionDigits: 0 });
  const usd = (v: number) => `$${v >= 1 ? n(v) : v.toLocaleString(LOCALES[lang], { maximumSignificantDigits: 3 })}`;
  return (
    <section>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={AURA_COIN} alt="" className="size-11 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <h2 className={h2}>$AURA</h2>
          <p className="text-[13px] text-muted-foreground">{tr("The token of the Sefaco games")}</p>
        </div>
        {!!s?.price && (
          <p className="shrink-0 text-right">
            <span className="num block text-[16px] font-bold">{usd(s.price)}</span>
            <span className="num block text-[13px] text-muted-foreground">{[s.mcap ? `${tr("Market cap")} ${usd(s.mcap)}` : null, s.holders ? `${n(s.holders)} ${tr("Holders").toLowerCase()}` : null].filter(Boolean).join(" · ")}</span>
          </p>
        )}
      </div>
      {!!held && !!s?.holders && s.holders < PIONEERS && <p className="mt-2 text-[14px] font-semibold">{tr("You are one of the pioneers.")}</p>}
      <div className="mt-3 flex h-[380px] flex-col [&>*]:min-h-0 [&>*]:flex-1">
        {s?.pool
          ? <ProChart compact mint={AURA_MINT} chain="solana" pool={s.pool} title="AURA" logo={AURA_COIN} mcapPerPrice={s.mcap && s.price ? s.mcap / s.price : null} />
          : <div className="flex items-center justify-center text-sm text-muted-foreground">{stats.isPending ? <Mirage className="size-5" /> : tr("Chart unavailable")}</div>}
      </div>
    </section>
  );
}

/** Achat et vente de $AURA sur place : la même boîte que le Terminal, signée par le wallet de la personne */
export function AuraTrade() {
  const { tr, lang } = useT();
  const { held } = useAura();
  const qc = useQueryClient();
  if (!AURA_MINT) return null;
  const n = (v: number) => v.toLocaleString(LOCALES[lang], { maximumFractionDigits: 0 });
  const after = () => { for (const ms of [3000, 9000]) setTimeout(() => { void qc.invalidateQueries({ queryKey: ["aura-held"] }); void qc.invalidateQueries({ queryKey: ["aura-stats"] }); }, ms); };
  return (
    <section>
      <SwapBox mint={AURA_MINT} onSwapped={after} />
      <p className="mt-3 text-[13px] leading-snug text-muted-foreground">
        {held != null && held >= ONLINE_AURA
          ? tr("You have enough $AURA to play online in Sefaco 3D.")
          : tr("To play online in Sefaco 3D, the game asks for at least {n} $AURA in your wallet.", { n: n(ONLINE_AURA) })}
        {" "}{tr("On Solana, $AURA appears under the ticker AURB.")}
      </p>
      <Link href={`/terminal?mint=${AURA_MINT}`} className="mt-2 inline-block text-[13px] font-semibold hover:underline">{tr("Open in the Terminal")}</Link>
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

/** À droite sur ordinateur : le graphique $AURA sur toute la largeur, puis l'achat et les jeux en deux colonnes */
export function GamingRails() {
  const { tr } = useT();
  const wide = useWide();
  return (
    <aside className="sticky top-0 hidden h-screen min-w-0 flex-1 overflow-y-auto scrollbar-none px-5 py-4 xl:block">
      {wide && (
        <>
          <AuraChart />
          <div className="mt-5 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 pb-6">
            <div className="space-y-8">
              <AuraTrade /><NextGames />
              <p className="text-xs text-muted-foreground">
                <Link href="/policy" className="hover:underline">{tr("ŌM Policy")}</Link> · <Link href="/privacy" className="hover:underline">{tr("Privacy Policy")}</Link> · <Link href="/faq" className="hover:underline">{tr("FAQ")}</Link> · © 2026 OMdotfun
              </p>
            </div>
            <div className="space-y-8"><GameModes /><StoreGames /></div>
          </div>
        </>
      )}
    </aside>
  );
}
