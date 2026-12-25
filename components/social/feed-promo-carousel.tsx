"use client";

import { CoinsIcon } from "@/components/shared/coins-icon";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BarChart3, Coins, ListChecks, Package, Rocket, Trophy, Users, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";

export type Slide = { icon: LucideIcon; accent: string; live: string; title: string; text: string; cta: string; href: string; needsWallet?: boolean };


/** Cartes qui défilent en haut du fil : parrainage, token, marché, hackathon, tâches du jour. */
const HIDE_KEY = "om_promo_hidden_until";
const HIDE_MS = 60 * 60 * 1000; // fermée : elle revient au bout d'une heure

export function FeedPromoCarousel() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const check = () => {
      let until = 0;
      try { until = Number(localStorage.getItem(HIDE_KEY) ?? 0); } catch { /* stockage indisponible */ }
      setHidden(Date.now() < until);
      return until;
    };
    const until = check();
    if (Date.now() >= until) return;
    const t = setTimeout(check, until - Date.now() + 500);
    return () => clearTimeout(t);
  }, []);
  if (hidden) return null;
  return <PromoCarouselCard onClose={() => { try { localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_MS)); } catch { /* ignore */ } setHidden(true); }} />;
}

export function useSlides(): Slide[] {
  const { tr } = useT();
  // Vrai chiffre de la plateforme pour la carte token (rien d'inventé)
  const [tokenCount, setTokenCount] = useState<number | null>(null);
  // L'annonce du cashback $WARREN ne s'affiche que quand il est vraiment lancé
  const [cashbackOn, setCashbackOn] = useState(false);
  useEffect(() => { fetch("/api/warren/cashback-status").then((r) => (r.ok ? r.json() : null)).then((j: { active?: boolean } | null) => setCashbackOn(!!j?.active)).catch(() => {}); }, []);
  useEffect(() => {
    fetch("/api/launchpad/platform-stats").then((r) => (r.ok ? r.json() : null))
      .then((j: { tokenCount?: number } | null) => { if (typeof j?.tokenCount === "number") setTokenCount(j.tokenCount); })
      .catch(() => {});
  }, []);
  return [
    { icon: Users, accent: "#34d399", live: tr("10% to 30% of fees, for life"), title: tr("Invite friends"), text: tr("You get 10% to 30% of the platform fee on each trade your friends make."), cta: tr("Get my link"), href: "/dashboard/referrals", needsWallet: true },
    { icon: CoinsIcon as unknown as typeof Rocket, accent: "#fb923c", live: tokenCount ? tr("{n} tokens launched", { n: tokenCount }) : tr("Live on Solana and Arc"), title: tr("Launch a token"), text: tr("Solana or Arc, in 2 minutes. Earn creator fees on every trade."), cta: tr("Launch a token"), href: "/launchpad/create", needsWallet: true },
    { icon: BarChart3, accent: "#38bdf8", live: tr("Open to everyone"), title: tr("Prediction markets"), text: tr("Ask any question, share it, earn when your followers bet."), cta: tr("Create a market"), href: "/pools", needsWallet: true },
    { icon: Trophy, accent: "#facc15", live: tr("Starts Nov 24"), title: tr("OM Hackathon"), text: tr("Up to 100,000 USDC. Launch a token, rally voters, climb the board."), cta: tr("Join the hackathon"), href: "/hackathon" },
    { icon: Coins, accent: "#c9a23c", live: tr("0% fee, wallet to wallet"), title: tr("Super tip in $WARREN"), text: tr("Tip the creators you love in $WARREN, straight to their wallet. OM takes nothing."), cta: tr("Tip in $WARREN"), href: "/?tip=warren" },
    ...(cashbackOn ? [{ icon: Coins, accent: "#c9a23c", live: tr("10% of fees back in $WARREN"), title: tr("Cashback in $WARREN on your trading"), text: tr("Every trade on OM gives you back 10% of the fees in $WARREN, sent to your Warren card automatically after $100 traded."), cta: tr("Trade now"), href: "/terminal?cashback=warren" }] : []),
    { icon: Package, accent: "#22c55e", live: tr("Win up to 10x"), title: tr("Omero Packs"), text: tr("Open a pack, reveal a card and win up to 10x in OMERO."), cta: tr("Open a pack"), href: "/packs" },
    { icon: ListChecks, accent: "#a78bfa", live: tr("New every day"), title: tr("Daily tasks"), text: tr("Post, share a market, invite someone. Every action earns OMERO."), cta: tr("See my tasks"), href: "/dashboard/tasks", needsWallet: true },
  ];
}

/** Bandeau d'annonces façon Trust Wallet : petit, une annonce à la fois, points verticaux à gauche, défilement vers le haut. */
function PromoCarouselCard({ onClose }: { onClose: () => void }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef<number | null>(null);
  const slides = useSlides();
  const n = slides.length;
  const go = useCallback((to: number) => setI(((to % n) + n) % n), [n]);

  useEffect(() => {
    if (paused) return;
    const id = setTimeout(() => go(i + 1), 5000);
    return () => clearTimeout(id);
  }, [i, paused, go]);

  const s = slides[i];
  const Icon = s.icon;
  const dest = !isAuthenticated && s.needsWallet ? null : s.href;
  const body = (
    <>
      {/* Points verticaux : l'annonce en cours est un trait plus long */}
      <span className="flex shrink-0 flex-col items-center gap-1" aria-hidden>
        {slides.map((_, k) => <span key={k} className={`w-[5px] rounded-full transition-all duration-300 ${k === i ? "h-4 bg-foreground" : "h-[5px] bg-foreground/25"}`} />)}
      </span>
      <span key={`ic-${i}`} className="promo-in relative flex size-[46px] shrink-0 items-center justify-center rounded-[14px] bg-muted text-foreground">
        <Icon className="size-6" strokeWidth={2.2} />
      </span>
      <span key={`tx-${i}`} className="promo-in min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold text-foreground">{s.title}</span>
        <span className="block truncate text-[14px] text-muted-foreground">{dest ? s.cta : tr("Connect to start")}</span>
      </span>
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-[20px] border border-border bg-card/60 py-2.5 pl-3.5 pr-10 text-left";

  return (
    <div className="relative px-4 pt-3"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientY; setPaused(true); }}
      onTouchEnd={(e) => {
        const d = touch.current != null ? e.changedTouches[0].clientY - touch.current : 0;
        touch.current = null; setPaused(false);
        if (Math.abs(d) > 30) go(i + (d < 0 ? 1 : -1));
      }}>
      {dest ? <Link href={dest} className={cls}>{body}</Link>
        : <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className={cls}>{body}</button>}
      <button onClick={onClose} aria-label={tr("Close")} className="absolute right-6 top-1/2 mt-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
      <style>{`.promo-in{animation:promo-in .45s cubic-bezier(.2,.9,.3,1) both}@keyframes promo-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.promo-in{animation:none}}`}</style>
    </div>
  );
}
