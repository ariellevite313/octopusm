"use client";
/**
 * WalletConnect (connexion d'un wallet mobile par QR code ou ouverture de son app) : réglages partagés et préchauffage.
 * Demande NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID (identifiant public gratuit, créé sur cloud.reown.com).
 */
export const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

/** Wallets proposes en premier dans la fenetre (la liste complete charge ensuite) : MetaMask, Trust, Rainbow, Coinbase, Phantom */
export const WC_QR_MODAL_OPTIONS = {
  themeMode: "dark" as const,
  explorerRecommendedWalletIds: [
    "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96",
    "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0",
    "1ae92b26df02f0abca6304df07debccd18262fdf5fe82daa81593582dac9a369",
    "fd20dc426fb37566d803205b19bbc1d4096b248ac04548e3cfb6b3a38bd033aa",
    "a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393",
  ],
};

/** Prechauffe WalletConnect des l'ouverture de la page : code charge et connexions reseau ouvertes avant le clic. */
export function prefetchWalletConnect(): void {
  if (typeof document === "undefined" || !WC_PROJECT_ID) return;
  for (const href of ["https://relay.walletconnect.org", "https://api.web3modal.org", "https://explorer-api.walletconnect.com"]) {
    if (!document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
      const l = document.createElement("link"); l.rel = "preconnect"; l.href = href; l.crossOrigin = "anonymous"; document.head.appendChild(l);
    }
  }
  void import("@walletconnect/ethereum-provider").catch(() => {});
}

export const toHex = (s: string) => `0x${Array.from(new TextEncoder().encode(s)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
