"use client";

import { browserRpc } from "@/lib/solana/browser-rpc";
import { useState, useEffect } from "react";
import { Transaction, PublicKey } from "@solana/web3.js";
import { createWalletClient, custom, type WalletClient } from "viem";
import { toast } from "sonner";
import { CoinsIcon } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { getProviderByType } from "@/lib/wallet/adapters";
import { arc } from "@/lib/arc-chain";
import { Mirage } from "@/components/shared/mirage";

// ── ABI minimal BondingCurve Arc ──────────────────────────────────────────────
const CLAIM_FEES_ABI = [
  {
    name: "claimFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "to", type: "address" }],
    outputs: [],
  },
] as const;

type SolanaWallet = {
  publicKey: PublicKey;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signAndSendTransaction?: (tx: Transaction, opts?: object) => Promise<{ signature: string }>;
  connect: () => Promise<{ publicKey: PublicKey }>;
};

type Props = {
  tokenId: string;
  walletAddress: string;
  poolAddress: string;
  chain?: string;           // "arc" | "solana" | undefined
  arcCurveAddress?: string; // arc_launch_id, adresse BondingCurve sur Arc
  /** true = token graduated to DAMM V2, fees come from locked LP */
  graduated?: boolean;
};

export function ClaimFeesButton({
  tokenId,
  walletAddress,
  poolAddress: _poolAddress,
  chain,
  arcCurveAddress,
  graduated = false,
}: Props) {
  const { walletType, selectedChain } = useAuth();
  const { t, tr } = useT();
  const [phase, setPhase]           = useState<"idle" | "building" | "signing" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg]     = useState("");
  const [claimable, setClaimable]   = useState<number | null>(null);
  const [feesUsd24h, setFeesUsd24h] = useState<number | null>(null);
  const [loadingAmt, setLoadingAmt] = useState(true);
  const [quoteSym, setQuoteSym]     = useState("SOL"); // DOGE, PEPE, CLT pour les paires spéciales

  const isArc = chain === "arc";

  // Fetch claimable amount on mount
  useEffect(() => {
    fetch(`/api/launchpad/${tokenId}/claim-fees`)
      .then(r => r.json())
      .then((body: { claimableUsdc?: number | null; claimableSol?: number | null; feesUsd24h?: number | null; quoteSymbol?: string }) => {
        if (body.quoteSymbol) setQuoteSym(body.quoteSymbol);
        // Arc returns claimableUsdc, Solana returns claimableSol
        const amount = body.claimableUsdc ?? body.claimableSol ?? null;
        setClaimable(amount);
        setFeesUsd24h(body.feesUsd24h ?? null);
      })
      .catch(() => {})
      .finally(() => setLoadingAmt(false));
  }, [tokenId]);

  // ── Arc claim (EVM / MetaMask) ─────────────────────────────────────────────
  async function handleClaimArc() {
    setPhase("building");
    setErrorMsg("");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const eth = (window as any).ethereum;
    if (!eth) {
      toast.error(t.metamaskNotFound);
      setPhase("idle");
      return;
    }

    try {
      await eth.request({ method: "eth_requestAccounts" });
    } catch {
      toast.error(t.connectMetamaskFirst);
      setPhase("idle");
      return;
    }

    // Vérifier que le bon wallet est connecté
    const accounts: string[] = await eth.request({ method: "eth_accounts" });
    if (!accounts[0] || accounts[0].toLowerCase() !== walletAddress.toLowerCase()) {
      toast.error(t.wrongWalletCreator(walletAddress.slice(-6)));
      setPhase("idle");
      return;
    }

    const walletClient: WalletClient = createWalletClient({
      account:   walletAddress as `0x${string}`,
      chain:     arc,
      transport: custom(eth),
    });

    setPhase("signing");
    try {
      const curveAddr = (arcCurveAddress ?? "") as `0x${string}`;
      const txHash = await walletClient.writeContract({
        chain:        arc,
        account:      walletAddress as `0x${string}`,
        address:      curveAddr,
        abi:          CLAIM_FEES_ABI,
        functionName: "claimFees",
        args:         [walletAddress as `0x${string}`],
        gasPrice:     BigInt("20000000000"),
      });

      setPhase("done");
      const label = claimable !== null ? tr("{amount} USDC claimed!", { amount: claimable.toFixed(6) }) : tr("Fees claimed!");
      toast.success(tr("{label}, Tx: {tx}…", { label, tx: txHash.slice(0, 10) }));

      // Log non-bloquant
      fetch("/api/dashboard/log-claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenId, walletAddress, amountSol: claimable, txSignature: txHash }),
      }).catch(() => {});
    } catch (e) {
      const raw = e instanceof Error ? e.message : "Transaction failed";
      const msg = /rejected|cancel/i.test(raw) ? "Transaction cancelled." : raw;
      setErrorMsg(msg);
      setPhase("error");
      if (!/rejected|cancel/i.test(raw)) toast.error(tr(msg));
    }
  }

  // ── Solana claim (Phantom / Solflare / Backpack) ──────────────────────────
  async function handleClaimSolana() {
    setPhase("building");
    setErrorMsg("");

    const wallet = (walletType && selectedChain === "solana")
      ? getProviderByType(walletType) as unknown as SolanaWallet | null
      : null;

    if (!wallet) {
      toast.error(t.solanaWalletNotFound);
      setPhase("idle");
      return;
    }

    try { await wallet.connect(); } catch {
      toast.error(t.connectWalletFirst);
      setPhase("idle");
      return;
    }

    if (wallet.publicKey?.toString() !== walletAddress) {
      toast.error(t.wrongWalletCreator(walletAddress.slice(-6)));
      setPhase("idle");
      return;
    }

    let txBase64: string;
    let claimableSol: number | null = null;
    try {
      const res = await fetch(`/api/launchpad/${tokenId}/claim-fees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress }),
      });
      const body = await res.json() as { transactionBase64?: string; claimableSol?: number; error?: string };
      if (!res.ok || !body.transactionBase64) throw new Error(body.error ?? "Failed to build transaction");
      txBase64 = body.transactionBase64;
      claimableSol = body.claimableSol ?? null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      setErrorMsg(msg);
      setPhase("error");
      toast.error(tr(msg));
      return;
    }

    setPhase("signing");
    try {
      const tx = Transaction.from(Buffer.from(txBase64, "base64"));
      let sig = "";
      if (wallet.signAndSendTransaction) {
        const res = await wallet.signAndSendTransaction(tx);
        sig = res.signature;
      } else {
        const signed = await wallet.signTransaction(tx);
        const { Connection } = await import("@solana/web3.js");
        const conn = new Connection(browserRpc(), "confirmed");
        sig = await conn.sendRawTransaction(signed.serialize(), { maxRetries: 3 });
      }

      setPhase("done");
      const label = claimableSol !== null ? tr("{amount} {unit} claimed!", { amount: claimableSol.toFixed(6), unit: quoteSym }) : tr("Fees claimed!");
      toast.success(tr("{label}, Sig: {sig}…", { label, sig: sig.slice(0, 8) }));

      if (claimableSol && claimableSol > 0) {
        fetch("/api/dashboard/log-claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tokenId, walletAddress, amountSol: claimableSol, txSignature: sig }),
        }).catch(() => {});
      }
    } catch (e) {
      const raw = e instanceof Error ? e.message : "Transaction failed";
      const msg = /rejected|cancel/i.test(raw) ? "Transaction cancelled." : raw;
      setErrorMsg(msg);
      setPhase("error");
      if (!/rejected|cancel/i.test(raw)) toast.error(tr(msg));
    }
  }

  // ── Dispatcher ─────────────────────────────────────────────────────────────
  async function handleClaim() {
    if (isArc) return handleClaimArc();
    return handleClaimSolana();
  }

  // ── Post-graduation Solana : lien Meteora si rien à claim DBC ─────────────
  if (!isArc && graduated && phase === "idle" && !loadingAmt && claimable !== null && claimable <= 0 && feesUsd24h === null) {
    return (
      <a
        href="https://app.meteora.ag"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline underline-offset-2"
      >
        <CoinsIcon className="size-3.5" />
        {tr("Claim fees on Meteora")}
      </a>
    );
  }

  if (phase === "done") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-up">
        {t.feeClaimed}
      </span>
    );
  }

  if (phase === "error") {
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs text-red-500">{tr(errorMsg)}</span>
        <button type="button" onClick={() => setPhase("idle")} className="text-xs text-muted-foreground underline">
          {t.retry}
        </button>
      </div>
    );
  }

  const busy  = phase === "building" || phase === "signing";
  const label = phase === "building" ? t.preparing : phase === "signing" ? t.signing : t.claimFees;
  const unit  = isArc ? "USDC" : quoteSym;

  return (
    <div className="space-y-2">
      {/* Claimable amount */}
      <div className="flex items-center gap-1.5">
        <CoinsIcon className="size-3.5 text-muted-foreground shrink-0" />
        {loadingAmt ? (
          <span className="text-xs text-muted-foreground">{t.loading}</span>
        ) : claimable !== null ? (
          <span className="text-sm font-semibold text-foreground">
            {claimable.toFixed(6)} {unit}
            <span className="ml-1 text-xs font-normal text-muted-foreground">{t.available}</span>
          </span>
        ) : feesUsd24h !== null ? (
          <span className="text-sm font-semibold text-foreground">
            ~${feesUsd24h.toFixed(2)}
            <span className="ml-1 text-xs font-normal text-muted-foreground">{tr("24h fees")}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>

      <button
        type="button"
        disabled={busy || (claimable !== null && claimable <= 0)}
        onClick={handleClaim}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/70 disabled:opacity-50 transition-colors"
      >
        {busy && <Mirage className="size-3.5" />}
        {label}
      </button>
    </div>
  );
}
