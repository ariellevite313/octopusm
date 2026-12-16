"use client";

import { useEffect, useRef } from "react";
import { PrivyProvider, usePrivy, useLogin } from "@privy-io/react-auth";
import { useCreateWallet } from "@privy-io/react-auth/solana";
import { createClient } from "@/lib/supabase/client";

export type SocialMethod = "twitter" | "github" | "twitch";
type Props = { method?: SocialMethod; onDone: (wallet: string) => void; onFail: (message: string) => void; onCancel: () => void };

/** Echange le jeton Privy contre une session OM (le serveur verifie tout, le client n'envoie que le jeton). */
async function openSession(getToken: () => Promise<string | null>, makeWallet: () => Promise<unknown>): Promise<{ wallet: string } | { error: string }> {
  for (let i = 0; i < 16; i++) {
    const token = await getToken();
    if (!token) return { error: "Sign-in failed" };
    const r = await fetch("/api/auth/privy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && j?.error === "Wallet not ready, try again") {
      // Wallet Solana embarqué pas encore créé par Privy : au 3e essai on le crée nous-mêmes (rien si il existe déjà)
      if (i === 2) await makeWallet().catch(() => {});
      await new Promise((ok) => setTimeout(ok, 2000));
      continue;
    }
    if (!r.ok || !j.access_token) return { error: j?.error ?? "Sign-in failed" };
    const { error } = await createClient().auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
    return error ? { error: error.message } : { wallet: j.wallet as string };
  }
  return { error: "Wallet not ready, try again" };
}

function Inner({ method = "twitter", onDone, onFail, onCancel }: Props) {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const { createWallet } = useCreateWallet();
  const started = useRef(false), exchanged = useRef(false);
  const { login } = useLogin({
    onComplete: () => {},
    onError: (e) => { if (!exchanged.current) (String(e).includes("exited") ? onCancel() : onFail(String(e))); },
  });

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    // Au retour de X (ou GitHub, Twitch), Privy termine seul la connexion à partir de l'adresse : pas de nouvelle fenêtre
    const returning = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("privy_oauth_code");
    if (!authenticated && !returning) login({ loginMethods: [method] });
  }, [ready, authenticated, login, method]);

  useEffect(() => {
    if (!ready || !authenticated || exchanged.current) return;
    exchanged.current = true;
    (async () => {
      const r = await openSession(getAccessToken, () => createWallet());
      // Nettoie l'adresse (paramètres OAuth de Privy)
      if (typeof window !== "undefined" && window.location.search.includes("privy_oauth")) {
        const u = new URL(window.location.href);
        ["privy_oauth_code", "privy_oauth_state", "privy_oauth_provider"].forEach((k) => u.searchParams.delete(k));
        window.history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
      }
      "wallet" in r ? onDone(r.wallet) : onFail(r.error);
    })();
  }, [ready, authenticated, getAccessToken, createWallet, onDone, onFail]);
  return null;
}

export default function XLoginFlow(props: Props) {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID as string;
  return (
    <PrivyProvider appId={appId} config={{
      loginMethods: ["twitter", "github", "twitch"],
      appearance: { theme: "dark" },
      embeddedWallets: { ethereum: { createOnLogin: "all-users" }, solana: { createOnLogin: "all-users" } },
    }}>
      <Inner {...props} />
    </PrivyProvider>
  );
}
