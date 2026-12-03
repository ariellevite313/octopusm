"use client";

/**
 * /mobile-connect
 *
 * Page de relais de session pour TWA.
 *
 * Flux :
 *  1. Dans le TWA, si le wallet n'est pas détecté, on redirige vers le deeplink
 *     du wallet (ex. Phantom) en passant cette page comme URL cible.
 *  2. Phantom ouvre cette page dans son navigateur intégré : window.phantom est injecté.
 *  3. On connecte automatiquement le wallet + signature + appel wallet-auth.
 *  4. On redirige vers https://omdot.fun/#twa_session=<tokens_b64>
 *  5. Android (Digital Asset Links) intercepte cet URL et le rouvre dans la TWA.
 *  6. auth-provider.tsx détecte #twa_session et restaure la session Supabase.
 */

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getProviderByType, type WalletType } from "@/lib/wallet/adapters";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";
import { Lock } from "lucide-react";

// ─── Helpers (dupliqués depuis lib/wallet/auth.ts pour éviter les imports circulaires) ──

function buildSignMessage(address: string, nonce: string): Uint8Array {
  const timestamp = new Date().toISOString();
  const message = `Sign in to OMdotfun\nAddress: ${address}\nNonce: ${nonce}\nTimestamp: ${timestamp}\nDomain: ${typeof window !== "undefined" ? window.location.hostname : ""}`;
  return new TextEncoder().encode(message);
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...Array.from(bytes)));
}

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ─── Page interne ─────────────────────────────────────────────────────────────

type Status = "waiting" | "connecting" | "signing" | "authenticating" | "redirecting" | "error";

function MobileConnectInner() {
  const searchParams = useSearchParams();
  const { tr } = useT();
  const attempted = useRef(false);
  const [status, setStatus] = useState<Status>("waiting");
  const [error, setError] = useState<string | null>(null);
  const [appHref, setAppHref] = useState<string | null>(null);

  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;

    const walletParam = searchParams.get("wallet") as WalletType | null;
    const refCode = searchParams.get("ref") ?? undefined;
    // URL de retour (la page d'accueil de la TWA)
    const returnBase = "https://omdot.fun/";
    // Lancé depuis l'APK : on revient dans l'app via son schéma omdot:// (pas de Digital Asset Links)
    const fromApp = searchParams.get("app") === "1";
    const goBack = (hash = "") => {
      if (fromApp) {
        const href = `omdot://session${hash}`;
        setAppHref(href);
        window.location.href = href;
      } else {
        window.location.href = `${returnBase}${hash}`;
      }
    };

    if (!walletParam) {
      goBack();
      return;
    }

    async function doConnect() {
      // 1. Attendre l'injection du wallet (max 4 s)
      setStatus("connecting");
      let provider = getProviderByType(walletParam!);
      if (!provider) {
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 100));
          provider = getProviderByType(walletParam!);
          if (provider) break;
        }
      }

      if (!provider) {
        // Wallet non détecté : on l'affiche (au lieu d'un retour silencieux qui masque la cause)
        setStatus("error");
        setError("Wallet not detected in this browser. Open this page from inside your wallet app.");
        return;
      }

      // Wallets EVM (MetaMask, Brume) : signature EVM (personal_sign), pas la signature Solana.
      // Le flux commun ouvre la session ici, puis on renvoie ses jetons comme pour les wallets Solana.
      if (walletParam === "metamask" || walletParam === "brume" || walletParam === "phantom_evm") {
        try {
          setStatus("signing");
          const { connectWalletAndAuth } = await import("@/lib/wallet/auth");
          const r = await connectWalletAndAuth(walletParam);
          if (!r.success) throw new Error(r.error ?? "Authentication failed.");
          const { data: sess } = await createClient().auth.getSession();
          if (!sess.session) throw new Error("Authentication failed.");
          setStatus("redirecting");
          goBack(`#twa_session=${encodeURIComponent(btoa(JSON.stringify({ access_token: sess.session.access_token, refresh_token: sess.session.refresh_token, wallet_type: "metamask" })))}`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "An error occurred.";
          if (/reject|cancel|denied|refused/i.test(msg)) { goBack(); return; }
          setStatus("error");
          setError(msg);
        }
        return;
      }

      try {
        // 2. Connecter le wallet
        await provider.connect();
        const address = provider.publicKey?.toString();
        if (!address) throw new Error("Unable to retrieve the public key.");

        // 3. Signer le message
        setStatus("signing");
        const nonce = generateNonce();
        const message = buildSignMessage(address, nonce);

        const signResult = await provider.signMessage!(message).catch(() =>
          provider.signMessage!(message, "utf8")
        );
        const signature: Uint8Array =
          signResult instanceof Uint8Array
            ? signResult
            : (signResult as { signature: Uint8Array }).signature;

        // 4. Authentifier via Edge Function
        setStatus("authenticating");
        const supabase = createClient();
        const { data, error: fnError } = await supabase.functions.invoke("wallet-auth", {
          body: {
            walletAddress: address,
            signature: toBase64(signature),
            nonce,
            message: toBase64(message),
            ...(refCode ? { ref_code: refCode } : {}),
          },
        });

        if (fnError || !data?.access_token || !data?.refresh_token) {
          throw new Error(fnError?.message ?? "Authentication failed.");
        }

        // 5. Encoder les tokens et rediriger vers la TWA
        setStatus("redirecting");
        const payload = btoa(
          JSON.stringify({
            access_token: data.access_token,
            refresh_token: data.refresh_token,
            wallet_type: walletParam,
          })
        );

        // Android routera https://omdot.fun/... vers la TWA grâce aux Digital Asset Links
        goBack(`#twa_session=${encodeURIComponent(payload)}`);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "An error occurred.";
        // Annulation utilisateur : retour silencieux
        if (/reject|cancel|denied|refused/i.test(msg)) {
          goBack();
          return;
        }
        setStatus("error");
        setError(msg);
      }
    }

    doConnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const labels: Record<Status, string> = {
    waiting:        T("Initializing…"),
    connecting:     T("Connecting to wallet…"),
    signing:        T("Waiting for signature…"),
    authenticating: T("Authenticating…"),
    redirecting:    T("Returning to the app…"),
    error:          T("Error"),
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background px-8 text-center text-foreground">
      <Lock size={48} strokeWidth={1.75} />
      <p className="text-xl font-bold">{status === "error" ? tr("Connection failed") : tr("Connecting…")}</p>
      <p className="text-[15px] text-muted-foreground">{status === "error" ? tr(error ?? "") : tr(labels[status])}</p>

      {status !== "error" && (
        <div className="size-9 animate-spin rounded-full border-[3px] border-border border-t-primary" />
      )}

      {/* Retour à l'app (geste utilisateur : certains navigateurs bloquent la redirection automatique) */}
      {appHref && status !== "error" && (
        <a href={appHref} className="mt-2 rounded-xl bg-foreground px-7 py-3 text-[15px] font-semibold text-background">
          {tr("Return to the app")}
        </a>
      )}

      {status === "error" && (
        <button
          onClick={() => { window.location.href = searchParams.get("app") === "1" ? "omdot://session" : "https://omdot.fun/"; }}
          className="mt-2 rounded-xl bg-foreground px-7 py-3 text-[15px] font-semibold text-background"
        >
          {tr("Back")}
        </button>
      )}
    </div>
  );
}

// ─── Export (enveloppe Suspense requise par useSearchParams) ──────────────────

export default function MobileConnectPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "100vh",
            background: "#0a0a0a",
          }}
        />
      }
    >
      <MobileConnectInner />
    </Suspense>
  );
}
