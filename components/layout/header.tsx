"use client";

import { X_LOGIN_ENABLED, XLogo } from "@/components/auth/x-login";
import { openSignIn } from "@/lib/wallet/open-sign-in";
import { thumb } from "@/lib/thumb";
import { StoreIcon } from "@/components/shared/store-icon";
import { MessagesMenuLink, NotificationMenuLink, useUnreadNotifications } from "@/components/social/notification-bell";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getWalletProfile } from "@/services/wallet-service";
import { SearchButton } from "@/components/social/search-overlay";
import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";
import { usePathname } from "next/navigation";
import { X, User as UserIcon } from "lucide-react";
import { WalletButton } from "./wallet-button";
import { LevelBadge } from "@/components/levels/level-badge";
import { MenuFooter, MenuSettingsPanel } from "@/components/layout/menu-settings";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";

const NAV_LINKS = [
  { href: "/hackathon",              label: T("Hackathon"),   badge: undefined, disabled: false },
  { href: "/",                        label: T("Feed"),        badge: undefined, disabled: false },
  { href: "/discover",                label: T("Store"),    badge: undefined, disabled: false },
  { href: "/gaming",                  label: T("Gaming"),      badge: undefined, disabled: false },
  { href: "/communities",             label: T("Communities"), badge: undefined, disabled: false },
  { href: "/prediction",              label: T("Markets"),     badge: undefined, disabled: false },
  { href: "/leaderboard", label: T("Leaderboard"), badge: undefined, disabled: false },
  { href: "/launchpad",               label: T("Launchpad"),   badge: undefined, disabled: false },
  { href: "/terminal",                label: T("Terminal"),    badge: undefined, disabled: false },
  { href: "/janus",                   label: T("Janus"),       badge: undefined, disabled: false },
  { href: "/packs",                   label: T("Packs"),       badge: undefined, disabled: false },
  { href: "/support",                 label: T("Support OM"),  badge: undefined, disabled: false },
  { href: "/nft",                     label: T("NFT"),         badge: undefined, disabled: false },
  { href: "/studio",                  label: T("Studio"),      badge: undefined, disabled: false },
  { href: "/ambassadors",             label: T("Ambassadors"), badge: undefined, disabled: false },
  { href: "/live",                    label: T("Live scores"), badge: undefined, disabled: false },
] satisfies { href: string; label: string; badge?: string; disabled: boolean; external?: boolean }[];

function isActive(href: string, pathname: string) {
  // "/" est le fil
  if (href === "/") return pathname === "/" || pathname.startsWith("/feed") || pathname.startsWith("/post/");
  if (href === "/launchpad") return pathname === "/launchpad" || pathname.startsWith("/launchpad/");
  return pathname === href || pathname.startsWith(href + "/");
}

export function Header() {
  const [open, setOpenRaw] = useState(false);
  const [settings, setSettings] = useState(false);
  const setOpen = (v: boolean) => { setOpenRaw(v); if (!v) setSettings(false); };
  const unread = useUnreadNotifications();

  // The desktop sidebar's "⋯" button opens this same menu
  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener("open-main-menu", openMenu);
    return () => window.removeEventListener("open-main-menu", openMenu);
  }, []);
  const pathname = usePathname();
  const { isAuthenticated, walletAddress, isAdmin } = useAuth();
  const { tr } = useT();
  const [drag, setDrag] = useState(0);
  const dragX = useRef<{ x: number; y: number; mode: "?" | "x" | "y" } | null>(null);
  // Menu ouvert : la page derrière ne défile plus (sinon le fil bougeait sous le menu)
  useEffect(() => {
    if (!open) return;
    const h = document.documentElement, b = document.body;
    const prev = [h.style.overflow, b.style.overflow];
    h.style.overflow = "hidden"; b.style.overflow = "hidden";
    return () => { h.style.overflow = prev[0]; b.style.overflow = prev[1]; };
  }, [open]);
  const { data: counts } = useQuery({
    queryKey: ["follow-counts", walletAddress],
    queryFn: () => fetch(`/api/follow?wallet=${encodeURIComponent(walletAddress ?? "")}`, { cache: "no-store" }).then((r) => r.json()) as Promise<{ followers: number; following: number }>,
    staleTime: 60_000,
    enabled: !!walletAddress && open,
  });
  const { data: me } = useQuery({ queryKey: ["wallet-profile", walletAddress], queryFn: () => getWalletProfile(walletAddress ?? ""), staleTime: 60_000, enabled: !!walletAddress });
  type NavLink = { href: string; label: string; badge?: string; disabled: boolean; external?: boolean };
  const links: NavLink[] = (NAV_LINKS as NavLink[])
    // Le lien Admin n'existe que pour l'admin connecté
    .concat(isAdmin ? [{ href: "/admin", label: T("Admin"), disabled: false }] : []);

  return (
    <>
      <header className={`chrome-top sticky top-0 z-50 w-full border-b border-border/60 bg-background lg:hidden ${pathname.startsWith("/profile/") || /^\/discover\/(?!submit)[^/]+$/.test(pathname) || /^\/squads(\/[^/]+)?$/.test(pathname) || pathname.startsWith("/leaderboard") || pathname === "/messages" ? "hidden" : ""}`}>
        <div className="relative mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
          {/* Téléphone : Store et recherche à gauche, logo au centre, profil à droite (comme X) */}
          <div className="flex items-center gap-1 md:hidden">
            <Link href="/discover" aria-label="OM Store" title="OM Store" className="flex size-9 shrink-0 items-center justify-center text-foreground transition-transform active:scale-95">
              <StoreIcon className="size-[19px]" />
            </Link>
          </div>
          <Link href="/" className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2.5 text-[17px] font-bold tracking-tight text-foreground md:static md:translate-x-0 lg:invisible">
            <BrandLogo size={32} />
            <span className="sr-only">OMdotfun</span>
          </Link>

          <nav className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-2xl bg-muted/70 p-1 text-sm scrollbar-none md:flex lg:hidden">
            {links.map(({ href, label, badge, disabled, external }) =>
              disabled ? (
                <span
                  key={label}
                  className="flex items-center gap-1.5 cursor-not-allowed text-muted-foreground/50 select-none"
                >
                  {tr(label)}
                  {badge && (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                      {tr(badge)}
                    </span>
                  )}
                </span>
              ) : (
                <Link
                  key={href}
                  href={href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 font-semibold transition-colors hover:text-foreground ${
                    !external && isActive(href, pathname)
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground"
                  }`}
                >
                  {tr(label)}
                  
                </Link>
              )
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2 md:flex">
              <Link href="/discover" aria-label="OM Store" title="OM Store" className="flex size-9 shrink-0 items-center justify-center text-foreground transition-transform active:scale-95">
                <StoreIcon className="size-[19px]" />
              </Link>
              <SearchButton />
            </div>
            {/* Icône NFT retirée pour le moment */}
            <WalletButton />
            {/* Photo de profil à la place des 3 barres : elle ouvre le menu */}
            <button data-tour="menu" onClick={() => setOpen(true)} aria-label={tr("Open navigation menu")} className="relative flex size-10 items-center justify-center text-foreground transition-transform active:scale-95">
              {isAuthenticated && me?.avatar_src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumb(me.avatar_src, 34)} alt="" className="size-[34px] rounded-full object-cover" />
              ) : (
                <span className="flex size-[34px] items-center justify-center rounded-full bg-muted"><UserIcon className="size-[18px]" /></span>
              )}
              {unread > 0 && <span className="absolute right-0.5 top-0.5 size-2.5 rounded-full bg-down ring-2 ring-background" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile nav drawer */}
      {(
        <>
          <div
            className={`fixed inset-0 z-[60] bg-black/60 transition-opacity duration-300 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
            style={drag ? { opacity: Math.max(0, 1 - drag / 300), transition: "none" } : undefined}
            onClick={() => setOpen(false)}
          />
          <div
            aria-hidden={!open}
            onTouchStart={(e) => { dragX.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: "?" }; }}
            onTouchMove={(e) => {
              // Glisser vers la droite pour fermer, seulement si le geste est d'abord horizontal (défiler ne déplace plus le menu)
              const d = dragX.current; if (!d) return;
              const dx = e.touches[0].clientX - d.x, dy = e.touches[0].clientY - d.y;
              if (d.mode === "?" && Math.hypot(dx, dy) > 10) d.mode = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.5 ? "x" : "y";
              if (d.mode === "x") setDrag(Math.max(0, dx));
            }}
            onTouchEnd={() => { if (drag > 80) setOpen(false); dragX.current = null; setDrag(0); }}
            className={`fixed inset-y-0 right-0 z-[60] flex w-[300px] max-w-[85vw] flex-col overflow-hidden overscroll-contain rounded-l-3xl border-l border-border bg-card shadow-xl ${open ? "" : "pointer-events-none"}`}
            style={{ transform: open ? `translateX(${drag}px)` : "translateX(105%)", transition: drag ? "none" : "transform .42s cubic-bezier(.2,.9,.25,1)", visibility: open || drag ? "visible" : undefined }}
          >
            {settings ? <MenuSettingsPanel onBack={() => setSettings(false)} onClose={() => setOpen(false)} /> : (<>
            {/* Une seule zone qui défile (en-tête, wallet et liens) : plus de liens qui passent sous « Mon wallet » */}
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
            {/* En-tête façon X : photo, nom, @pseudo, abonnements et abonnés */}
            <div className="px-5 pb-1 pt-5">
              <div className="flex items-start justify-between">
                {isAuthenticated && walletAddress ? (
                  <Link href={`/profile/${walletAddress}`} onClick={() => setOpen(false)}>
                    {me?.avatar_src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb(me.avatar_src, 48)} alt="" className="size-12 rounded-full object-cover" />
                    ) : <span className="flex size-12 items-center justify-center rounded-full bg-muted"><UserIcon className="size-6" /></span>}
                  </Link>
                ) : <span className="text-lg font-bold tracking-tight text-foreground">{tr("Menu")}</span>}
                <button onClick={() => setOpen(false)} aria-label={tr("Close menu")} className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted">
                  <X className="size-4" />
                </button>
              </div>
              {isAuthenticated && walletAddress && (
                <div className="mt-2 flex items-start gap-2">
                <Link href={`/profile/${walletAddress}`} onClick={() => setOpen(false)} className="block min-w-0 flex-1">
                  <p className="truncate text-[17px] font-extrabold text-foreground">{me?.display_name || me?.username || `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}`}</p>
                  {me?.username && <p className="truncate text-[14px] text-muted-foreground">@{me.username}</p>}
                  {counts && (
                    <p className="mt-2 text-[14px] text-muted-foreground">
                      <span className="font-bold text-foreground">{counts.following.toLocaleString("en-US")}</span> {tr("Following")}
                      <span className="ml-3 font-bold text-foreground">{counts.followers.toLocaleString("en-US")}</span> {tr("Followers")}
                    </p>
                  )}
                </Link>
                {/* Niveau de gains, à droite du nom */}
                {open && <LevelBadge wallet={walletAddress} size={44} mine onClick={() => setOpen(false)} />}
                </div>
              )}
            </div>
            {/* Wallet, only reachable from this menu on mobile */}
            <div className="px-3 pt-3">
              {isAuthenticated && walletAddress ? (
                // « Mon wallet » seul : la photo, le nom et l'adresse sont déjà ailleurs
                <button type="button" onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent("open-wallet-profile")); }}
                  className="flex w-full items-center gap-2.5 rounded-2xl bg-muted px-4 py-3.5 text-left transition-colors hover:bg-muted/70">
                  <span className="size-2 rounded-full bg-up" />
                  <span className="text-[15px] font-semibold text-foreground">{tr("My wallet")}</span>
                </button>
              ) : (
                <div className="space-y-2">
                  {X_LOGIN_ENABLED && (
                    <button type="button" onClick={() => { setOpen(false); openSignIn("x"); }}
                      className="btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px]">
                      <XLogo className="size-4" />{tr("Continue with X")}
                    </button>
                  )}
                  <button type="button" onClick={() => { setOpen(false); openSignIn(); }}
                    className={`flex h-12 w-full items-center justify-center rounded-2xl text-[15px] ${X_LOGIN_ENABLED ? "border border-border font-semibold text-foreground hover:bg-muted" : "btn-primary"}`}>
                    {tr("Connect Wallet")}
                  </button>
                </div>
              )}
            </div>
            <nav className="flex flex-col gap-1 p-3">
              <NotificationMenuLink active={pathname.startsWith("/notifications")} onClick={() => setOpen(false)} />
              <MessagesMenuLink active={pathname.startsWith("/messages")} onClick={() => setOpen(false)} />
              {isAuthenticated && <Link href="/bookmarks" onClick={() => setOpen(false)} className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition-colors hover:bg-muted hover:text-foreground ${pathname.startsWith("/bookmarks") ? "bg-muted text-foreground" : "text-muted-foreground"}`}>{tr("Bookmarks")}</Link>}
              {links.map(({ href, label, badge, disabled, external }) =>
                disabled ? (
                  <span
                    key={label}
                    className="flex items-center gap-2 rounded-2xl px-4 py-3.5 text-[15px] font-semibold text-muted-foreground/50 cursor-not-allowed select-none"
                  >
                    {tr(label)}
                    {badge && (
                      <span className="text-[9px] font-normal text-muted-foreground/60">
                        {tr(badge).toLowerCase()}
                      </span>
                    )}
                  </span>
                ) : (
                  <Link
                    key={href}
                    href={href}
                    target={external ? "_blank" : undefined}
                    rel={external ? "noopener noreferrer" : undefined}
                    onClick={() => setOpen(false)}
                    className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition-colors hover:bg-muted hover:text-foreground ${
                      !external && isActive(href, pathname)
                        ? "text-foreground bg-muted"
                        : "text-muted-foreground"
                    }`}
                  >
                    {tr(label)}
                    
                  </Link>
                )
              )}
              {isAuthenticated && (
                <Link
                  href="/dashboard/launchpad"
                  onClick={() => setOpen(false)}
                  className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition-colors hover:bg-muted hover:text-foreground ${isActive("/dashboard/launchpad", pathname) ? "bg-muted text-foreground" : "text-muted-foreground"}`}
                >
                  {tr("My tokens")}
                </Link>
              )}
            </nav>
            </div>
            <div className="shrink-0"><MenuFooter onSettings={() => setSettings(true)} /></div>
            </>)}
          </div>
        </>
      )}
    </>
  );
}
