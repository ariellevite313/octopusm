"use client";

/**
 * LaunchButton — multi-transaction launch flow.
 *
 * SOL meme token (no stockSymbol):
 *   TX A  platform fee only                → no Phantom warning
 *   TX B  Meteora DBC create pool (creates the mint) + optional first buy
 *
 * xStock-paired token (stockSymbol set):
 *   TX A  platform fee only               → no Phantom warning
 *   TX B  DBC createConfig               → "Proceed anyway" in Phantom
 *   TX C  DBC createPool                 → "Proceed anyway" in Phantom
 *
 * When TX B/C throws (Phantom fires error even after "Proceed anyway"), we
 * immediately call /check-pool to detect if the pool was actually created
 * on-chain before showing any error to the user.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Transaction, PublicKey } from "@solana/web3.js";
import { toast } from "sonner";
import { Rocket, CheckCircle2, Clock, Wallet } from "lucide-react";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";
import { useAuth } from "@/providers/auth-provider";
import { getProviderByType, normalizeSolanaProvider, type SolanaProvider, type WalletType } from "@/lib/wallet/adapters";
import { Mirage } from "@/components/shared/mirage";

// ── Types ─────────────────────────────────────────────────────────────────────

type Phase =
  | "ready"
  | "pick-wallet"    // Wallet selector shown before TX A
  | "signing-a"
  | "sending-a"
  | "signing-b"
  | "sending-b"
  | "signing-c"      // xStock only — TX C (DBC createPool)
  | "sending-c"      // xStock only
  | "confirming"
  | "done"
  | "error";

type StatusResponse = { status: string; mintAddress: string | null; isScheduled: boolean };

type SolanaWallet = {
  publicKey: { toString(): string };
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signAndSendTransaction?: (tx: Transaction, opts?: object) => Promise<{ signature: string }>;
  connect: () => Promise<{ publicKey?: { toString(): string } }>;
};

// Même détection que la connexion au site (wallets injectés + Wallet Standard), au format de Phantom.
const byType = (t: WalletType) => getProviderByType(t) as unknown as SolanaWallet | null;
const norm = (p: unknown) => (p ? normalizeSolanaProvider(p as SolanaProvider) as unknown as SolanaWallet : null);

// ── Multi-wallet support ───────────────────────────────────────────────────────

type WalletConfig = {
  id: string;
  name: string;
  icon: string;        // optional fallback
  iconUrl?: string;    // logo URL
  recommended?: boolean;
  get: () => SolanaWallet | null;
  installUrl: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = () => (typeof window !== "undefined" ? (window as any) : null);

const WALLET_CONFIGS: WalletConfig[] = [
  {
    // Wallet des connexions X, GitHub, Twitch (Privy) : seulement s'il est le wallet de la session
    id: "privy",
    name: "OM Wallet",
    icon: "",
    iconUrl: "/icon-192.png",
    get: () => byType("privy"),
    installUrl: "https://omdot.fun",
  },
  {
    id: "solflare",
    name: "Solflare",
    icon: "",
    iconUrl: "https://solflare.com/favicon.ico",
    recommended: true,
    get: () => byType("solflare"),
    installUrl: "https://solflare.com",
  },
  {
    id: "phantom",
    name: "Phantom",
    icon: "",
    iconUrl: "https://phantom.app/favicon.ico",
    get: () => byType("phantom"),
    installUrl: "https://phantom.app",
  },
  {
    id: "backpack",
    name: "Backpack",
    icon: "",
    iconUrl: "https://backpack.app/favicon.ico",
    get: () => byType("backpack"),
    installUrl: "https://backpack.app",
  },
  {
    id: "okx",
    name: "OKX Wallet",
    icon: "",
    iconUrl: "https://www.okx.com/favicon.ico",
    get: () => norm(w()?.okxwallet?.solana),
    installUrl: "https://www.okx.com/web3",
  },
  {
    id: "coinbase",
    name: "Coinbase Wallet",
    icon: "",
    iconUrl: "https://www.coinbase.com/favicon.ico",
    get: () => norm(w()?.coinbaseSolana),
    installUrl: "https://www.coinbase.com/wallet",
  },
  {
    id: "trust",
    name: "Trust Wallet",
    icon: "",
    iconUrl: "https://trustwallet.com/favicon.ico",
    get: () => byType("trustwallet"),
    installUrl: "https://trustwallet.com",
  },
  {
    id: "robinhood",
    name: "Robinhood",
    icon: "",
    iconUrl: "/robinhood-logo.png",
    get: () => byType("robinhood"),
    installUrl: "https://robinhood.com/us/en/support/articles/connect-to-dapps",
  },
  {
    id: "brume",
    name: "Brume",
    icon: "",
    iconUrl: "/wallets/brume.png",
    get: () => byType("brume"),
    installUrl: "https://brume.cash",
  },
];

function getInstalledWallets(): WalletConfig[] {
  if (typeof window === "undefined") return [];
  return WALLET_CONFIGS.filter(c => c.get() !== null);
}

async function broadcastTx(signedTx: Transaction): Promise<string> {
  const { Connection } = await import("@solana/web3.js");
  for (const rpc of [
    "https://solana-rpc.publicnode.com",
    "https://api.mainnet-beta.solana.com",
    "https://rpc.ankr.com/solana",
  ]) {
    try {
      return await new Connection(rpc, "confirmed").sendRawTransaction(
        signedTx.serialize(), { maxRetries: 3 }
      );
    } catch { /* try next */ }
  }
  throw new Error(T("All RPCs failed — please try again"));
}

async function signAndBroadcast(
  wallet: SolanaWallet,
  txBase64: string,
  onSending: () => void,
): Promise<string> {
  const tx = Transaction.from(Buffer.from(txBase64, "base64"));
  if (wallet.signAndSendTransaction) {
    const r = await wallet.signAndSendTransaction(tx, { maxRetries: 3, preflightCommitment: "confirmed" });
    onSending();
    return r.signature;
  }
  const signed = await wallet.signTransaction(tx);
  onSending();
  return broadcastTx(signed);
}

/**
 * "Wallet first" pour la transaction de pool (TX B, chemin SOL) :
 * on retire la pré-signature du serveur, le wallet signe EN PREMIER
 * (signTransaction, pas signAndSend), puis le serveur ajoute la signature
 * de la mint et diffuse. Phantom ne voit plus une transaction déjà signée
 * par un tiers — cause principale de son avertissement.
 */
async function walletFirstSignAndSend(
  wallet: SolanaWallet,
  txBase64: string,
  tokenId: string,
  walletAddress: string,
  onSending: () => void,
  tr: ReturnType<typeof useT>["tr"],
): Promise<string> {
  const tx = Transaction.from(Buffer.from(txBase64, "base64"));
  // Wallet sans signTransaction (certains wallets mobiles) : la transaction déjà signée par le serveur part
  // telle quelle par signAndSendTransaction, comme avant le passage « wallet d'abord ».
  if (typeof wallet.signTransaction !== "function" && wallet.signAndSendTransaction) {
    const r = await wallet.signAndSendTransaction(tx, { maxRetries: 3, preflightCommitment: "confirmed" });
    onSending();
    return r.signature;
  }
  const me = new PublicKey(walletAddress);
  for (const s of tx.signatures) {
    if (!s.publicKey.equals(me)) s.signature = null;
  }
  const signed = await wallet.signTransaction(tx);
  onSending();
  const res = await fetch(`/api/launchpad/${tokenId}/cosign-send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      signedTransactionBase64: Buffer.from(signed.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64"),
      walletAddress,
    }),
  });
  const body = await res.json() as { signature?: string; error?: string };
  if (!res.ok || !body.signature) throw new Error(body.error ?? tr("Broadcast failed ({status})", { status: res.status }));
  return body.signature;
}

/** Wait for a transaction to reach "confirmed" status before proceeding. */
async function waitForConfirmation(sig: string): Promise<void> {
  const { Connection } = await import("@solana/web3.js");
  const RPCS = [
    "https://solana-rpc.publicnode.com",
    "https://api.mainnet-beta.solana.com",
    "https://rpc.ankr.com/solana",
  ];
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    for (const rpc of RPCS) {
      try {
        const status = await new Connection(rpc, "confirmed").getSignatureStatus(sig);
        // L'erreur d'abord : une transaction échouée est aussi « confirmée ».
        if (status.value?.err) throw new Error("TX failed on-chain");
        const cs = status.value?.confirmationStatus;
        if (cs === "confirmed" || cs === "finalized") return;
      } catch (e) {
        if (e instanceof Error && e.message.includes("failed on-chain")) throw e;
        /* try next RPC */
      }
    }
  }
  // 30s timeout — proceed anyway
}

// ── Component ─────────────────────────────────────────────────────────────────

type Props = { tokenId: string; walletAddress: string; isScheduled: boolean; autoStart?: boolean };

export function LaunchButton({ tokenId, walletAddress, isScheduled, autoStart = false }: Props) {
  const router = useRouter();
  const { t, tr } = useT();
  const { walletType } = useAuth();
  const [phase, setPhase]     = useState<Phase>("ready");
  const [mintAddress, setMintAddress] = useState<string | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [, setHasTxA]  = useState(true);
  // Whether this is a 3-TX xStock flow (determines labels + TX C step)
  const [hasThreeTx, setHasThreeTx] = useState(false);

  // The wallet chosen by the user in the picker
  const selectedWalletRef   = useRef<SolanaWallet | null>(null);
  // ID of the selected wallet config (e.g. "phantom", "solflare")
  const selectedWalletIdRef = useRef<string | null>(null);

  useEffect(() => {
    fetch(`/api/launchpad/${tokenId}/status`)
      .then(r => r.json())
      .then((b: StatusResponse) => {
        if (b.mintAddress) setMintAddress(b.mintAddress);
        if (b.status === "active" || b.status === "graduated") { setPhase("done"); return; }
        // Token encore "pending" : la pool existe peut-être déjà sur la chaîne (lancement interrompu). On la cherche et on active.
        if (b.status === "pending" && b.mintAddress) {
          fetch(`/api/launchpad/${tokenId}/check-pool`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ walletAddress }),
          })
            .then(r => r.json())
            .then((c: { found?: boolean }) => { if (c.found) { setPhase("done"); router.refresh(); } })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [tokenId, walletAddress, router]);

  /**
   * After a TX B/C error, check if the pool was actually created on-chain.
   * Phantom often fires an error callback even after "Proceed anyway" succeeds.
   * Returns true if we detected success and navigated away.
   */
  const checkPoolAndFinish = useCallback(async (): Promise<boolean> => {
    try {
      const r = await fetch(`/api/launchpad/${tokenId}/check-pool`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress }),
      });
      const b = await r.json() as { found?: boolean };
      if (b.found) {
        setPhase("done");
        toast.success(isScheduled ? t.tokenScheduled : t.tokenLaunched);
        setTimeout(() => router.push(`/launchpad/${tokenId}`), 1500);
        return true;
      }
    } catch { /* non-fatal */ }

    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 3000));
      try {
        const s = await fetch(`/api/launchpad/${tokenId}/status`).then(r => r.json()) as { status: string };
        if (s.status === "active" || s.status === "graduated") {
          setPhase("done");
          toast.success(isScheduled ? t.tokenScheduled : t.tokenLaunched);
          setTimeout(() => router.push(`/launchpad/${tokenId}`), 1500);
          return true;
        }
      } catch { /* non-fatal */ }

      if (i % 3 === 2) {
        try {
          const r2 = await fetch(`/api/launchpad/${tokenId}/check-pool`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ walletAddress }),
          });
          const b2 = await r2.json() as { found?: boolean };
          if (b2.found) {
            setPhase("done");
            toast.success(isScheduled ? t.tokenScheduled : t.tokenLaunched);
            setTimeout(() => router.push(`/launchpad/${tokenId}`), 1500);
            return true;
          }
        } catch { /* non-fatal */ }
      }
    }
    return false;
  }, [tokenId, walletAddress, isScheduled, router]);

  /** Sign TX C and confirm (xStock only). */
  const signTxC = useCallback(async (wallet: SolanaWallet, txCBase64: string) => {
    setPhase("signing-c");
    let poolSig = "";
    try {
      poolSig = await walletFirstSignAndSend(wallet, txCBase64, tokenId, walletAddress, () => setPhase("sending-c"), tr);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      console.error("[launch] TX C failed:", raw);
      setPhase("confirming");
      const found = await checkPoolAndFinish();
      if (!found) {
        const isCancel = /rejected|cancel|annul|refus|abort|denied/i.test(raw);
        setError(isCancel
          ? tr("Pool creation cancelled. Click Retry — your fee won't be charged again.")
          : tr("TX C failed: {error}", { error: raw }));
        setPhase("error");
      }
      return;
    }

    setPhase("confirming");
    try {
      const res = await fetch(`/api/launchpad/${tokenId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txSignature: poolSig, walletAddress }),
      });
      const body = await res.json() as { ok?: boolean; error?: string };
      if (res.status === 422) { setError(tr("Transaction failed on-chain. Click Retry.")); setPhase("error"); return; }
      if (!res.ok || !body.ok) {
        // Le serveur n'a pas pu activer le token (pool pas encore visible, etc.) : on cherche la pool
        // directement sur la chaîne. On ne dit "lancé" que si le token est vraiment actif.
        const found = await checkPoolAndFinish();
        if (!found) {
          setError(tr("Transaction pending — wait a few seconds then click Retry."));
          setPhase("error");
        }
        return;
      }
    } catch {
      const found = await checkPoolAndFinish();
      if (!found) {
        setError(tr("Transaction pending — wait a few seconds then click Retry."));
        setPhase("error");
      }
      return;
    }

    setPhase("done");
    toast.success(isScheduled ? t.tokenScheduledDate : t.tokenLaunched);
    setTimeout(() => router.push(`/launchpad/${tokenId}`), 1500);
  }, [tokenId, walletAddress, isScheduled, router, checkPoolAndFinish, tr]);

  // ── Core launch flow (runs after wallet is selected) ─────────────────────────
  const runLaunchFlow = useCallback(async (wallet: SolanaWallet) => {
    setError(null);

    setPhase("signing-a");
    let txABase64: string | null;
    let txBBase64: string;
    let txCBase64: string | null = null;
    try {
      const res = await fetch(`/api/launchpad/${tokenId}/prepare-tx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress }),
      });
      const body = await res.json() as {
        txABase64?: string | null;
        txBBase64?: string;
        txCBase64?: string | null;
        mintAddress?: string;
        alreadyLaunched?: boolean;
        error?: string;
      };
      // La pool existait déjà : le serveur vient d'activer le token, rien à signer.
      if (res.ok && body.alreadyLaunched) {
        if (body.mintAddress) setMintAddress(body.mintAddress);
        setPhase("done");
        toast.success(isScheduled ? t.tokenScheduled : t.tokenLaunched);
        setTimeout(() => router.push(`/launchpad/${tokenId}`), 1500);
        return;
      }
      if (!res.ok || (!body.txBBase64 && !body.txCBase64)) throw new Error(body.error ?? tr("Failed to prepare transactions"));
      txABase64  = body.txABase64  ?? null;
      txBBase64  = body.txBBase64 ?? "";
      txCBase64  = body.txCBase64  ?? null;
      setHasTxA(txABase64 !== null);
      setHasThreeTx(txCBase64 !== null);
      if (body.mintAddress) setMintAddress(body.mintAddress);
    } catch (e) {
      const raw = e instanceof Error ? e.message : tr("Preparation failed");
      const msg = /rejected|cancel|annul|refus|abort/i.test(raw) ? tr("Cancelled.") : tr(raw);
      setError(msg); setPhase("error"); toast.error(msg); return;
    }

    // ── TX A ─────────────────────────────────────────────────────────────────
    if (txABase64) {
      let txASig = "";
      try {
        txASig = await signAndBroadcast(wallet, txABase64, () => setPhase("sending-a"));
      } catch (e) {
        const raw = e instanceof Error ? e.message : tr("TX A failed");
        setError(/rejected|cancel|annul|refus|abort/i.test(raw) ? tr("Cancelled.") : tr(raw));
        setPhase("error");
        return;
      }
      try {
        await waitForConfirmation(txASig);
      } catch {
        setError(tr("Mint creation failed on-chain. Click Retry."));
        setPhase("error");
        return;
      }
      // Les frais sont payés : le serveur le vérifie sur la chaîne et ne les redemandera pas aux essais suivants.
      try {
        await fetch(`/api/launchpad/${tokenId}/record-fee-tx`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feeTxSig: txASig }),
        });
      } catch { /* non bloquant */ }
    } else {
      toast.info(t.feeAlreadyPaid);
    }

    // ── xStock : la config existe déjà (essai précédent), il ne reste que la pool ──
    if (!txBBase64 && txCBase64) {
      await signTxC(wallet, txCBase64);
      return;
    }

    // ── Sign TX B immediately ───────────────────────────────────
    setPhase("signing-b");
    let txBSig = "";
    try {
      // Wallet d'abord, serveur ensuite — aussi pour les tokens xStock
      txBSig = await walletFirstSignAndSend(wallet, txBBase64, tokenId, walletAddress, () => setPhase("sending-b"), tr);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      console.error("[launch] TX B failed:", raw);
      setPhase("confirming");
      const found = await checkPoolAndFinish();
      if (!found) {
        const isCancel = /rejected|cancel|annul|refus|abort|denied/i.test(raw);
        setError(isCancel
          ? tr("Pool creation cancelled. Click Retry — your fee won't be charged again.")
          : tr("TX B failed: {error}", { error: raw }));
        setPhase("error");
      }
      return;
    }

    // ── xStock: wait for TX B, then sign TX C ────────────────────────────────
    if (txCBase64) {
      try {
        await waitForConfirmation(txBSig);
      } catch {
        setError(tr("DBC config creation failed on-chain. Click Retry."));
        setPhase("error");
        return;
      }
      await signTxC(wallet, txCBase64);
      return;
    }

    // ── SOL path: attendre la pool sur la chaîne, puis confirmer ─────────────
    setPhase("confirming");
    try {
      await waitForConfirmation(txBSig);
    } catch {
      setError(tr("Transaction failed on-chain. Click Retry."));
      setPhase("error");
      return;
    }
    try {
      const res = await fetch(`/api/launchpad/${tokenId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txSignature: txBSig, walletAddress }),
      });
      const body = await res.json() as { ok?: boolean; error?: string };
      if (res.status === 422) { setError(tr("Transaction failed on-chain. Click Retry.")); setPhase("error"); return; }
      if (!res.ok || !body.ok) {
        // Le serveur n'a pas pu activer tout de suite : on cherche la pool directement sur la chaîne.
        const found = await checkPoolAndFinish();
        if (!found) { setError(tr("Transaction pending — wait a few seconds then click Retry.")); setPhase("error"); }
        return;
      }
    } catch {
      const found = await checkPoolAndFinish();
      if (!found) { setError(tr("Transaction pending — wait a few seconds then click Retry.")); setPhase("error"); }
      return;
    }

    setPhase("done");
    toast.success(isScheduled ? t.tokenScheduledDate : t.tokenLaunched);
    setTimeout(() => router.push(`/launchpad/${tokenId}`), 1500);
  }, [tokenId, walletAddress, isScheduled, router, checkPoolAndFinish, signTxC, tr]);

  // ── Called when user picks a wallet from the picker ──────────────────────────
  const handleWalletSelected = useCallback(async (cfg: WalletConfig) => {
    const wallet = cfg.get();
    if (!wallet) { toast.error(t.walletNotFoundInstall(cfg.name)); return; }
    try { await wallet.connect(); } catch { toast.error(t.unlockWallet); return; }
    if (wallet.publicKey?.toString() !== walletAddress) {
      toast.error(t.wrongWalletEnding(walletAddress.slice(-6)));
      return;
    }
    selectedWalletRef.current   = wallet;
    selectedWalletIdRef.current = cfg.id;
    await runLaunchFlow(wallet);
  }, [walletAddress, runLaunchFlow]);

  const handleLaunch = useCallback(async () => {
    setError(null);
    // Le wallet avec lequel l'utilisateur est connecté au site passe en premier, sans demander.
    const connectedId = walletType === "trustwallet" ? "trust" : walletType;
    const connected = WALLET_CONFIGS.find((c) => c.id === connectedId && c.get() !== null);
    if (connected) { await handleWalletSelected(connected); return; }
    const installed = getInstalledWallets();
    if (installed.length === 0) {
      toast.error(t.noSolanaWallet);
      return;
    }
    if (installed.length === 1) {
      await handleWalletSelected(installed[0]);
      return;
    }
    setPhase("pick-wallet");
  }, [handleWalletSelected, walletType]);

  // Lancement direct après la création (depuis l'assistant) — une seule fois
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void handleLaunch();
  }, [autoStart, handleLaunch]);

  // ── Render ────────────────────────────────────────────────────────────────────

  if (phase === "done") {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3 text-up">
          <CheckCircle2 className="size-5" />
          <span className="text-sm font-semibold">
            {isScheduled ? tr("Scheduled! Coming soon.") : tr("Launched successfully!")}
          </span>
        </div>
        {mintAddress && (
          <div className="rounded-xl border border-border bg-muted/20 px-4 py-3">
            <p className="text-xs text-muted-foreground mb-1">{tr("Contract address (CA)")}</p>
            <button
              type="button"
              onClick={() => { navigator.clipboard.writeText(mintAddress); toast.success(t.caCopied); }}
              className="font-mono text-xs text-violet-600 dark:text-violet-400 break-all hover:underline text-left w-full"
            >
              {mintAddress}
            </button>
          </div>
        )}
      </div>
    );
  }

  if (phase === "pick-wallet") {
    const installed = getInstalledWallets();
    return (
      <div className="space-y-3">
        <p className="text-sm font-medium text-foreground">{tr("Choose your wallet")}</p>
        <div className="space-y-2">
          {WALLET_CONFIGS.map(cfg => {
            const isInstalled = installed.some(wc => wc.id === cfg.id);
            return (
              <button
                key={cfg.id}
                type="button"
                disabled={!isInstalled}
                onClick={() => handleWalletSelected(cfg)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm font-medium text-foreground hover:bg-muted/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Wallet className="size-5 shrink-0 text-muted-foreground" />
                <span className="flex-1 text-left flex items-center gap-2">
                  {cfg.name}
                  {cfg.recommended && (
                    <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-400">
                      {tr("Recommended")}
                    </span>
                  )}
                </span>
                {isInstalled ? (
                  <span className="text-xs text-up font-normal">{tr("Detected")}</span>
                ) : (
                  <a
                    href={cfg.installUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    className="text-xs text-violet-600 dark:text-violet-400 hover:underline font-normal"
                  >
                    {tr("Install")}
                  </a>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setPhase("ready")}
          className="w-full text-center text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          {tr("Cancel")}
        </button>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-down whitespace-pre-line">
          {error ? tr(error) : error}
        </div>
        <button
          type="button"
          onClick={() => { setError(null); setPhase("ready"); }}
          className="w-full rounded-xl border border-border bg-muted px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted/70 transition-colors"
        >
          {tr("Retry")}
        </button>
      </div>
    );
  }

  const totalSteps = hasThreeTx ? 3 : 2;
  const labels: Record<Phase, string> = {
    ready:          isScheduled ? tr("Sign & Schedule Launch") : tr("Sign & Launch"),
    "pick-wallet":  tr("Choose wallet…"),
    "signing-a":    tr("Step 1/{total} — Approve in wallet…", { total: totalSteps }),
    "sending-a":    tr("Paying creation fee…"),
    "signing-b":    hasThreeTx
                      ? tr("Step 2/{total} — Approve DBC config in wallet…", { total: totalSteps })
                      : tr("Step 2/{total} — Approve pool in wallet…", { total: totalSteps }),
    "sending-b":    hasThreeTx ? tr("Creating DBC config…") : tr("Creating pool…"),
    "signing-c":    tr("Step 3/{total} — Approve pool in wallet…", { total: totalSteps }),
    "sending-c":    tr("Creating pool…"),
    confirming:     tr("Confirming…"),
    done:           tr("Done"),
    error:          tr("Error"),
  };

  const busy = phase !== "ready";

  return (
    <div className="space-y-4">
      {isScheduled && (
        <div className="flex items-center gap-2 rounded-xl bg-violet-500/10 border border-violet-500/20 px-4 py-2.5 text-xs text-violet-700 dark:text-violet-300">
          <Clock className="size-3.5 shrink-0" />
          {tr("Token won't be tradeable until the scheduled launch date.")}
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={handleLaunch}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-5 py-3 text-sm font-semibold text-background hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        {busy ? <Mirage className="size-4" /> : <Rocket className="size-4" />}
        {labels[phase]}
      </button>

      {phase === "ready" && (
        <p className="text-center text-xs text-muted-foreground">
          {tr("2 signatures: fee + pool (3 for stock-paired tokens).")}
        </p>
      )}
    </div>
  );
}
