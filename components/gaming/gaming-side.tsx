"use client";

/** À droite de la page Gaming (en bas sur téléphone) : la recharge $AURA. */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mirage } from "@/components/shared/mirage";
import { GameReviews } from "@/components/gaming/game-reviews";
import { useAuth } from "@/providers/auth-provider";
import { AURA_COIN, AURA_MINT } from "@/lib/aura";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";

const load = () => <div className="flex h-full min-h-[120px] items-center justify-center text-muted-foreground"><Mirage className="size-5" /></div>;
const SwapBox = dynamic(() => import("@/components/swap/swap-box").then((m) => m.SwapBox), { ssr: false, loading: load });

const h2 = "text-xl font-extrabold tracking-tight";

/** Vrai à partir de 1280 px : la recharge n'est montée en colonne que sur ordinateur */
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

/** Un détenteur de $AURA s'appelle un « Gamer » (défini dans les règles). Sous ce nombre, il est encore un pionnier */
const PIONEERS = 1000;

function useAura() {
  const { walletAddress } = useAuth();
  const solana = !!walletAddress && !walletAddress.startsWith("0x");
  const holders = useQuery({
    queryKey: ["aura-holders"], staleTime: 300_000, enabled: !!AURA_MINT,
    queryFn: () => fetch(`/api/launchpad/token-stats/${AURA_MINT}`).then((x) => x.json()).then((x) => (x.holders ?? null) as number | null),
  });
  const held = useQuery({
    queryKey: ["aura-held", walletAddress], staleTime: 30_000, enabled: solana && !!AURA_MINT,
    queryFn: () => fetch(`/api/warren/holding?wallet=${walletAddress}&token=aura`).then((r) => r.json()).then((h) => (h.amount ?? null) as number | null),
  });
  return { holders: holders.data ?? null, held: held.data ?? null };
}

/** En-tête $AURA : ni prix, ni graphique, ni capitalisation ici, car $AURA sert à jouer */
function AuraHead() {
  const { tr, lang } = useT();
  const { holders } = useAura();
  return (
    <div className="mb-3 flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={AURA_COIN} alt="" className="size-11 shrink-0 object-contain" />
      <div className="min-w-0">
        <h2 className={h2}>$AURA</h2>
        <p className="text-[13px] text-muted-foreground">{tr("The token of the Sefaco games")}{holders ? ` · ${tr(holders === 1 ? "1 Gamer" : "{n} Gamers", { n: holders.toLocaleString(LOCALES[lang]) })}` : ""}</p>
      </div>
    </div>
  );
}

/** Achat et vente de $AURA sur place : la même boîte que le Terminal, signée par le wallet de la personne */
export function AuraTrade() {
  const { tr } = useT();
  const { holders, held } = useAura();
  const qc = useQueryClient();
  if (!AURA_MINT) return null;
  const after = () => { for (const ms of [3000, 9000]) setTimeout(() => { void qc.invalidateQueries({ queryKey: ["aura-held"] }); }, ms); };
  return (
    <section>
      <SwapBox mint={AURA_MINT} onSwapped={after} />
      {!!held && !!holders && holders < PIONEERS && <p className="mt-3 text-[14px] font-semibold">{tr("You are one of the pioneers.")}</p>}
    </section>
  );
}

/** Téléphone : un seul bouton ; l'achat s'ouvre dans une fenêtre en bas de l'écran */
export function BuyAura() {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  // Ouvert depuis la carte Aura City du wallet : /gaming?topup=1
  useEffect(() => { if (new URLSearchParams(window.location.search).has("topup")) setOpen(true); }, []);
  if (!AURA_MINT) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[16px] font-bold text-background transition-opacity active:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={AURA_COIN} alt="" className="size-6 object-contain" />{tr("Top up AURA on my card")}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="$AURA" className="max-h-[92vh] w-full max-w-md overflow-y-auto scrollbar-none rounded-t-[28px] border-t border-border bg-background px-4 pb-8 pt-2 md:rounded-[28px] md:border">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[17px] font-bold">{tr("Top up AURA on my card")}</span>
              <button onClick={() => setOpen(false)} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
            </div>
            <AuraTrade />
          </div>
        </div>, document.body)}
    </>
  );
}

/** À droite sur ordinateur : la recharge $AURA sur toute la largeur, puis les avis des joueurs */
export function GamingRails() {
  const wide = useWide();
  return (
    <aside className="sticky top-0 hidden h-screen min-w-0 flex-1 overflow-y-auto scrollbar-none px-5 py-4 xl:block">
      {wide && <div className="space-y-8 pb-6"><div><AuraHead /><AuraTrade /></div><GameReviews /></div>}
    </aside>
  );
}
