"use client";

import { CoinsIcon } from "@/components/shared/coins-icon";
import { useEffect, useState } from "react";
import { BarChart3, Coins, ListChecks, Package, Rocket, Trophy, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useT } from "@/lib/i18n";

export type Slide = { icon: LucideIcon; accent: string; live: string; title: string; text: string; cta: string; href: string; needsWallet?: boolean };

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
