"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart2, MessageSquare, Search, Trophy } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { getWalletProfile } from "@/services/wallet-service";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";

/**
 * Menu du bas, identique dans les deux sections (mêmes places) :
 *   1. Feed · 2. Terminal · 3. Leaderboard · 4. Marchés · 5. profil (ordre fixe)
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

// Ordre fixe, quelle que soit la section : les boutons ne bougent plus quand on passe du Terminal aux marchés
const BOARD: Item = { label: T("Leaderboard"), href: "/leaderboard", icon: Trophy, active: (p) => p.startsWith("/leaderboard") || p === "/squads" };
const ORDER: Item[] = [FEED, TOKENS, BOARD, MARKETS];
const NAV: Record<Section, Item[]> = { predict: ORDER, launchpad: ORDER };

const KEY = "om_nav_section";

export function BottomNav() {
  const [mounted, setMounted] = useState(false);
  // Une feuille ou une fenêtre ouverte (fond noir plein écran) : le menu se cache pour ne pas couvrir ses boutons
  const [overlay, setOverlay] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const shown = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"], .fixed.inset-0[class*="bg-black/"]')].some((el) => {
        if (el.classList.contains("pointer-events-none")) return false;
        const cs = getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05;
      });
      setOverlay(shown);
    }); };
    const mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-modal"] });
    check();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, []);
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

  const cls = (active: boolean) =>
    `relative z-[1] flex h-14 flex-1 items-center justify-center rounded-full transition-colors ${active ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`;
  // Pastille qui glisse jusqu'à l'onglet actif (UI Moments, Tab Bar)
  const n = NAV[section].length;
  const activeIdx = NAV[section].findIndex((it) => it.active(pathname));
  // Pastille « liquide » : le bord qui part en avant bouge d'abord, l'autre suit (elle s'étire puis se resserre)
  const prevIdx = useRef(activeIdx);
  const dir = activeIdx > prevIdx.current ? 1 : activeIdx < prevIdx.current ? -1 : 0;
  useEffect(() => { prevIdx.current = activeIdx; }, [activeIdx]);
  const seg = `((100% - 12px - ${(n - 1) * 4}px) / ${n})`;
  const ease = "cubic-bezier(.3,1.25,.4,1)";
  const lead = `.34s ${ease}`, follow = `.34s ${ease} .1s`;
  if (!mounted) return null;
  if (overlay) return null;
  const tourId = (href: string) => (href === "/" ? "feed" : href === "/terminal" ? "terminal" : href === "/prediction" ? "markets" : "leaderboard");

  // Comme Trust Wallet : les onglets dans une pilule, et le bouton Menu rond à part (le profil est dans le menu)
  return (
    <nav ref={navRef} className="chrome-bottom fixed inset-x-4 bottom-4 z-40 flex items-center gap-3 md:hidden" style={{ marginBottom: android ? "0px" : "env(safe-area-inset-bottom, 0px)" }}>
      <div className="nav-pill nav-tabs relative flex flex-1 gap-1 p-1.5">
        {activeIdx >= 0 && (
          <span aria-hidden className="nav-pill-active pointer-events-none absolute bottom-1.5 top-1.5 rounded-full"
            style={{
              left: `calc(6px + ${activeIdx} * (${seg} + 4px))`, right: `calc(6px + ${n - 1 - activeIdx} * (${seg} + 4px))`,
              transition: `left ${dir > 0 ? follow : lead}, right ${dir < 0 ? follow : lead}`,
            }} />
        )}
        {NAV[section].map(({ label, href, icon: Icon, active }) => {
          const on = active(pathname);
          // Onglet actif : icône pleine qui rebondit
          const filled = href === "/" || href === "/leaderboard";
          return (
            <Link key={href} href={href} data-tour={tourId(href)} className={cls(on)}>
              <span key={on ? "on" : "off"} className={on ? "nav-ico-on" : "nav-ico"}>
                <Icon className="size-[25px]" strokeWidth={on ? 2.1 : 1.6} {...(on && filled ? { fill: "currentColor", fillOpacity: 1 } : {})} />
              </span>
              <span className="sr-only">{tr(label)}</span>
            </Link>
          );
        })}
      </div>
      {/* Recherche dans le bouton rond (le menu s'ouvre depuis la photo de profil en haut) */}
      <button data-tour="search" onClick={() => window.dispatchEvent(new CustomEvent("open-search"))} aria-label={tr("Search")}
        className="nav-pill relative flex size-[68px] shrink-0 items-center justify-center rounded-full text-foreground">
        <Search className="size-[25px]" strokeWidth={1.7} />
      </button>
    </nav>
  );
}
