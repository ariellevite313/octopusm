import { STALE_BUILD_BOOT } from "@/lib/stale-build";
import { MainShell, FooterSlot } from "@/components/desktop/main-shell";
import { MessageAlert } from "@/components/messages/message-alert";
import type { Metadata, Viewport } from "next";
import { COLOR_MODE_BOOT } from "@/lib/color-mode";
import { CARD_STYLE_BOOT } from "@/lib/card-style";
import { Providers } from "@/providers/providers";
import { HeaderSwitch } from "@/components/layout/header-switch";
import { Footer } from "@/components/layout/footer";
import { CategoryNavWrapper } from "@/components/layout/category-nav-wrapper";
import { AgeGate } from "@/components/layout/age-gate";
import { WeeklyBoxPopup } from "@/components/dashboard/weekly-box-popup";
import { Celebrations } from "@/components/shared/celebrations";
import { CoachTour } from "@/components/onboarding/coach-tour";
import { ChillLauncher } from "@/components/social/chill-launcher";
import { ComposeLauncher } from "@/components/social/compose-launcher";
import { RefCapture } from "@/components/layout/ref-capture";
import { ImageRescue } from "@/components/shared/image-rescue";
import { RootBottomNav } from "@/components/layout/root-bottom-nav";
import { ScrollChrome } from "@/components/layout/scroll-chrome";
import { WarrenWatcher } from "@/components/warren/warren";
import { SearchOverlay } from "@/components/social/search-overlay";
import { DesktopSidebar } from "@/components/desktop/desktop-sidebar";
import { getDistinctCategories } from "@/services/prediction-service";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://omdot.fun";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Barre du navigateur / statut Android : couleur du fond de la page (clair / sombre), plus d'orange
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#07060c" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "ŌM",
  appleWebApp: { capable: true, title: "ŌM", statusBarStyle: "black-translucent" },
  title: {
    default: "OMdotfun · Prediction markets & token launchpad",
    template: "%s · OMdotfun",
  },
  description: "Trade real-world events and launch tokens in minutes. Prediction markets and a token launchpad on Solana and Arc.",
  keywords: ["prediction market", "solana", "crypto prediction", "pari mutuel", "USDC", "web3"],
  authors: [{ name: "OMdotfun" }],
  creator: "OMdotfun",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "OMdotfun",
    images: [{ url: "/og-omdot.png", width: 1200, height: 630, alt: "OMdotfun, prediction markets & token launchpad" }],
    title: "OMdotfun · Prediction markets & token launchpad",
    description: "Trade real-world events and launch tokens in minutes. Prediction markets and a token launchpad on Solana and Arc.",
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-omdot.png"],
    title: "OMdotfun · Prediction markets & token launchpad",
    description: "Trade real-world events and launch tokens in minutes. Prediction markets and a token launchpad on Solana and Arc.",
  },
  icons: { icon: "/og-logo.png", apple: "/og-logo.png" },
  manifest: "/manifest.json",
  robots: { index: true, follow: true },
  alternates: { canonical: SITE_URL },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const categories = await getDistinctCategories();

  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: COLOR_MODE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: CARD_STYLE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: STALE_BUILD_BOOT }} />
        {/* Entrée comme l'app X : le chat Omero au centre sur fond uni, puis il grandit et s'efface sur le site. Une fois par session. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem("om-splash"))document.documentElement.classList.add("om-splashed");else sessionStorage.setItem("om-splash","1")}catch(e){document.documentElement.classList.add("om-splashed")}` }} />
        <div id="om-splash" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/omdot-icon.png" alt="" width={84} height={84} />
        </div>
        <Providers>
          <RefCapture />
          <ImageRescue />
          <AgeGate />
          <WeeklyBoxPopup />
          <Celebrations />
          <MessageAlert />
          <CoachTour />
          <ChillLauncher />
          <ComposeLauncher />
          <div className="flex min-h-screen">
          <DesktopSidebar />
          <div className="flex min-h-screen min-w-0 flex-1 flex-col">
            <HeaderSwitch />
            <CategoryNavWrapper categories={categories} />
            <MainShell>{children}</MainShell>
            <FooterSlot><Footer /></FooterSlot>
            <RootBottomNav />
            <ScrollChrome />
            <WarrenWatcher />
            <SearchOverlay />
          </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
