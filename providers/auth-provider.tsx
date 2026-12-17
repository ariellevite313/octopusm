"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { isAdminWallet } from "@/lib/wallet/auth";
import type { WalletType } from "@/lib/wallet/adapters";
import { detectChain, type ChainId } from "@/lib/chains";

// ─── Context ──────────────────────────────────────────────────────────────────

interface AuthContextValue {
  walletAddress:  string | null;
  walletType:     WalletType | null;
  selectedChain:  ChainId | null;   // auto-détecté depuis walletType
  isAdmin:        boolean;
  isLoading:      boolean;
  isAuthenticated: boolean;
  setWalletType:  (type: WalletType | null) => void;
}

const AuthContext = createContext<AuthContextValue>({
  walletAddress:  null,
  walletType:     null,
  selectedChain:  null,
  isAdmin:        false,
  isLoading:      true,
  isAuthenticated: false,
  setWalletType:  () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

// ─── Provider ─────────────────────────────────────────────────────────────────

const LS_WALLET_TYPE_KEY = "octo_wallet_type";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletType, setWalletTypeState] = useState<WalletType | null>(() => {
    if (typeof window === "undefined") return null;
    return (localStorage.getItem(LS_WALLET_TYPE_KEY) as WalletType | null) ?? null;
  });
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // selectedChain est toujours dérivé de walletType, pas de state séparé
  const selectedChain: ChainId | null = detectChain(walletType);

  const supabase = createClient();

  const setWalletType = useCallback((type: WalletType | null) => {
    setWalletTypeState(type);
    if (typeof window !== "undefined") {
      if (type) {
        localStorage.setItem(LS_WALLET_TYPE_KEY, type);
      } else {
        localStorage.removeItem(LS_WALLET_TYPE_KEY);
      }
    }
  }, []);

  // Type de wallet perdu (stockage vidé) : une adresse 0x ne peut venir que d'un wallet EVM
  useEffect(() => {
    if (walletAddress && !walletType && /^0x[0-9a-fA-F]{40}$/.test(walletAddress)) setWalletType("metamask");
  }, [walletAddress, walletType, setWalletType]);

  // Adresse Solana : le serveur dit si c'est le wallet d'une connexion X, GitHub ou Twitch (Privy).
  // Sur ordinateur, l'extension Phantom était prise à tort pour ce wallet : tips, envois et trades échouaient.
  useEffect(() => {
    if (!walletAddress || walletAddress.startsWith("0x") || walletType === "privy" || typeof window === "undefined") return;
    let off = false;
    fetch("/api/auth/wallet-kind", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j: { social?: boolean; wallet?: string | null } | null) => {
      if (off) return;
      if (j?.social && (!j.wallet || j.wallet === walletAddress)) { setWalletType("privy"); return; }
      if (walletType) return;
      // Sinon, type perdu : le wallet du navigateur s'il est là (Phantom, Solflare, Backpack)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      const found: WalletType | null = w.phantom?.solana?.isPhantom ? "phantom" : w.solflare?.isSolflare ? "solflare" : w.backpack ? "backpack" : null;
      if (found) setWalletType(found);
    }).catch(() => {});
    return () => { off = true; };
  }, [walletAddress, walletType, setWalletType]);

  const checkAdmin = useCallback(async () => {
    const admin = await isAdminWallet();
    setIsAdmin(admin);
  }, []);

  useEffect(() => {
    // ── Relais de session TWA ────────────────────────────────────────────────
    // Après connexion dans le navigateur de Phantom, on est redirigé vers
    // https://omdot.fun/#twa_session=<tokens_b64>. Android l'ouvre dans la TWA.
    // On restaure ici la session Supabase depuis le hash, puis on nettoie l'URL.
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    if (hash.includes("twa_session=")) {
      const match = hash.match(/twa_session=([^&]*)/);
      if (match) {
        try {
          const decoded = JSON.parse(atob(decodeURIComponent(match[1])));
          // Un lien piégé peut porter la session d'un autre compte (connexion forcée) : on demande confirmation
          let relayWallet = "";
          try {
            const part = String(decoded.access_token ?? "").split(".")[1] ?? "";
            relayWallet = String(JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")))?.app_metadata?.wallet_address ?? "");
          } catch { /* jeton illisible */ }
          const short = relayWallet ? `${relayWallet.slice(0, 4)}...${relayWallet.slice(-4)}` : "";
          const accepted = !!relayWallet && window.confirm(`Sign in with wallet ${short}? Only accept if you just connected this wallet yourself.`);
          if (!accepted) history.replaceState(null, "", window.location.pathname + window.location.search);
          if (accepted && decoded.access_token && decoded.refresh_token) {
            supabase.auth
              .setSession({
                access_token: decoded.access_token,
                refresh_token: decoded.refresh_token,
              })
              .then(() => {
                if (decoded.wallet_type) {
                  localStorage.setItem(LS_WALLET_TYPE_KEY, decoded.wallet_type);
                  setWalletTypeState(decoded.wallet_type as WalletType);
                }
              })
              .catch(() => { /* ignore, getSession ci-dessous prendra le relais */ });
            // Nettoyer l'URL pour ne pas exposer les tokens dans l'historique
            if (typeof window !== "undefined") {
              history.replaceState(
                null,
                "",
                window.location.pathname + window.location.search
              );
            }
          }
        } catch { /* JSON ou base64 invalide, on ignore */ }
      }
    }
    // ────────────────────────────────────────────────────────────────────────

    // Secours : la session du navigateur peut manquer un instant (jeton en cours de renouvellement) alors que
    // le serveur voit bien le wallet. On demande au serveur avant d'afficher « Connect wallet ».
    const fromServer = () => fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((j: { wallet?: string | null } | null) => j?.wallet ?? null).catch(() => null);

    supabase.auth.getSession()
      .then(async ({ data }) => {
        const address = data.session?.user?.app_metadata?.wallet_address ?? (await fromServer());
        if (address) {
          setWalletAddress(address);
          // Compte ouvert avec X, GitHub ou Twitch (wallet créé par Privy) : son wallet signe par le pont Privy
          if (data.session?.user?.app_metadata?.privy_user_id) setWalletTypeState((cur) => cur ?? "privy");
          void checkAdmin();
          // Remet la session du navigateur à jour à partir du cookie du serveur
          if (!data.session) void supabase.auth.refreshSession().catch(() => {});
        } else {
          setWalletType(null);
        }
      })
      .catch(async () => { const w = await fromServer(); if (w) { setWalletAddress(w); void checkAdmin(); } })
      .finally(() => setIsLoading(false));

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        const address = session?.user?.app_metadata?.wallet_address;
        if (address) {
          setWalletAddress(address);
          if (session?.user?.app_metadata?.privy_user_id) setWalletTypeState((cur) => cur ?? "privy");
          void checkAdmin();
        } else if (event === "SIGNED_OUT") {
          setWalletAddress(null);
          setIsAdmin(false);
          setWalletType(null);
        } else {
          // Pas de session dans le navigateur sans déconnexion demandée : on vérifie auprès du serveur
          void fromServer().then((w) => {
            if (w) { setWalletAddress(w); return; }
            setWalletAddress(null);
            setIsAdmin(false);
            setWalletType(null);
          });
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AuthContext.Provider
      value={{
        walletAddress,
        walletType,
        selectedChain,
        isAdmin,
        isLoading,
        isAuthenticated: !!walletAddress,
        setWalletType,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
