"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart2, Menu, MessageSquare, Trophy } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { getWalletProfile } from "@/services/wallet-service";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";

/**
 * Menu du bas, identique dans les deux sections (mêmes places) :
 *   1. Feed (accueil) · 2. accueil de la section · 3. classement · 4. autre section · 5. profil
 */
type Section = "launchpad" | "predict";
type Item = { label: string; href: string; icon: typeof BarChart2; active: (p: string) => boolean };

const isLaunchpadPath = (p: string) =>
  p === "/terminal" || p.startsWith("/terminal/") || p === "/launchpad" || p.startsWith("/launchpad/") || p.startsWith("/dashboard/launchpad") || p === "/leaderboard/launchpad";
const isPredictPath = (p: string) =>
  p === "/prediction" || p.startsWith("/prediction/") || p.startsWith("/pools") || p.startsWith("/crypto") ||
  p.startsWith("/updown") || p === "/leaderboard/predictions" || p.startsWith("/archive") || p.startsWith("/dashboard/predictions");

/** Icône du Terminal (même dessin que dans l'en-tête) */
function TerminalIcon({ className, strokeWidth = 1.75 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth * 1.15} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4.5 5.5l5.5 5.5-5.5 5.5" /><path d="M12.5 18.5h7.5" />
    </svg>
  );
}
// Le launchpad est rangé dans le Terminal : le menu mène au Terminal
const TOKENS: Item = { label: T("Terminal"), href: "/terminal", icon: TerminalIcon as unknown as typeof BarChart2, active: (p) => p === "/terminal" || p.startsWith("/terminal/") || p === "/launchpad" || (p.startsWith("/launchpad/") && !p.startsWith("/launchpad/create")) };
const MARKETS: Item = { label: T("Markets"), href: "/prediction", icon: BarChart2, active: (p) => p === "/prediction" };
const FEED: Item = { label: T("Feed"), href: "/", icon: MessageSquare, active: (p) => p === "/" || p === "/feed" || p.startsWith("/post/") };

const NAV: Record<Section, Item[]> = {
  predict: [FEED, MARKETS, { label: T("Leaderboard"), href: "/leaderboard/predictions", icon: Trophy, active: (p) => p === "/leaderboard/predictions" }, TOKENS],
  launchpad: [FEED, TOKENS, { label: T("Leaderboard"), href: "/leaderboard/launchpad", icon: Trophy, active: (p) => p === "/leaderboard/launchpad" }, MARKETS],
};

const KEY = "om_nav_section";

export function BottomNav() {
  const [mounted, setMounted] = useState(false);
  const [last, setLast] = useState<Section>("launchpad");
  const { isAuthenticated, walletAddress } = useAuth();
  const { tr } = useT();
  const pathname = usePathname();
  const { data: me } = useQuery({
    queryKey: ["wallet-profile", walletAddress],
    queryFn: () => getWalletProfile(walletAddress ?? ""),
    staleTime: 60_000,
    enabled: !!walletAddress,
  });

  useEffect(() => {
    setMounted(true);
    try { const v = localStorage.getItem(KEY); if (v === "launchpad" || v === "predict") setLast(v); } catch { /* stockage indisponible */ }
  }, []);

  // Section courante ; sur les pages communes (Feed, profil, FAQ…) on garde la dernière section visitée
  const section: Section = isLaunchpadPath(pathname) ? "launchpad" : isPredictPath(pathname) ? "predict" : last;
  useEffect(() => {
    if (section !== last) setLast(section);
    try { localStorage.setItem(KEY, section); } catch { /* stockage indisponible */ }
  }, [section, last]);

  // Position réelle du menu : le bouton Buy/Sell s'en sert pour rester juste au-dessus (Phantom, navigateurs intégrés)
  const navRef = useRef<HTMLElement>(null);
  const android = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const vh = window.visualViewport?.height ?? window.innerHeight;
      if (r.height > 0) root.style.setProperty("--om-nav-top", `${Math.max(0, Math.round(vh - r.top))}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); window.visualViewport?.removeEventListener("resize", measure); root.style.removeProperty("--om-nav-top"); };
  }, [mounted, section]);

  if (!mounted) return null;

  const cls = (active: boolean) =>
    `relative z-[1] flex h-14 flex-1 items-center justify-center rounded-full transition-colors ${active ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`;
  // Pastille qui glisse jusqu'à l'onglet actif (UI Moments, Tab Bar)
  const n = NAV[section].length;
  const activeIdx = NAV[section].findIndex((it) => it.active(pathname));
  const tourId = (href: string) => (href === "/" ? "feed" : href === "/terminal" ? "terminal" : href === "/prediction" ? "markets" : "leaderboard");

  // Comme Trust Wallet : les onglets dans une pilule, et le bouton Menu rond à part (le profil est dans le menu)
  return (
    <nav ref={navRef} className="chrome-bottom fixed inset-x-4 bottom-4 z-40 flex items-center gap-3 md:hidden" style={{ marginBottom: android ? "0px" : "env(safe-area-inset-bottom, 0px)" }}>
      <div className="nav-pill relative flex flex-1 gap-1 p-1.5">
        {activeIdx >= 0 && (
          <span aria-hidden className="nav-pill-active pointer-events-none absolute bottom-1.5 top-1.5 rounded-full transition-transform duration-[420ms]"
            style={{ left: 6, width: `calc((100% - 12px - ${(n - 1) * 4}px) / ${n})`, transform: `translateX(calc(${activeIdx} * (100% + 4px)))`, transitionTimingFunction: "cubic-bezier(.2,.9,.3,1.12)" }} />
        )}
        {NAV[section].map(({ label, href, icon: Icon, active }) => {
          const on = active(pathname);
          return (
            <Link key={href} href={href} data-tour={tourId(href)} className={cls(on)}>
              <Icon className="size-[26px]" strokeWidth={on ? 2.25 : 1.75} />
              <span className="sr-only">{tr(label)}</span>
            </Link>
          );
        })}
      </div>
      <button data-tour="menu" onClick={() => window.dispatchEvent(new CustomEvent("open-main-menu"))} aria-label={tr("Menu")}
        className="nav-pill relative flex size-[68px] shrink-0 items-center justify-center rounded-full text-foreground">
        {isAuthenticated && walletAddress && me?.avatar_src ? (
          <span className="relative">
            <Menu className="size-[26px]" strokeWidth={1.9} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={me.avatar_src} alt="" className="absolute -bottom-2.5 -right-3 size-[18px] rounded-full object-cover ring-2 ring-background" />
          </span>
        ) : <Menu className="size-[26px]" strokeWidth={1.9} />}
      </button>
    </nav>
  );
}
