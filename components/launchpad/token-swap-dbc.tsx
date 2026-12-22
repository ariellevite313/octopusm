"use client";

/**
 * TokenSwapDBC, on-platform swap widget for Meteora DBC bonding curve tokens.
 * Supports both BUY (SOL → token) and SELL (token → SOL).
 */

import { browserRpc } from "@/lib/solana/browser-rpc";
import { SolanaMark } from "@/components/shared/solana-mark";
import { useState, useEffect, useCallback, useRef } from "react";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { Settings2, CheckCircle2, ArrowUpDown } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { getProviderByType } from "@/lib/wallet/adapters";
import { currentPath, signWithoutProvider } from "@/lib/wallet/sign-fallback";
import { SwapKeypad } from "@/components/launchpad/swap-keypad";
import { XStockIcon } from "@/components/shared/xstock-icon";
import { useT, Rich } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";
import { DOGE_MINT } from "@/lib/solana/doge";
import { pairQuoteByMint } from "@/lib/solana/quotes";
import { Mirage } from "@/components/shared/mirage";

// ── Constants ─────────────────────────────────────────────────────────────────

const SLIP_OPTIONS  = [{ label: "0.5%", bps: 50 }, { label: "1%", bps: 100 }, { label: "3%", bps: 300 }];
const PCT_SHORTCUTS = [25, 50, 75, 100];

function fmtTokens(raw: number, decimals: number, loc = "en-US"): string {
  const n       = raw / Math.pow(10, decimals);
  const rounded = Math.floor(n);
  return rounded.toLocaleString(loc);
}

function fmtSol(lamports: number): string {
  return (lamports / 1e9).toFixed(4);
}

// ── Types ─────────────────────────────────────────────────────────────────────

type Direction = "buy" | "sell";

type Props = {
  poolAddress:       string;
  mintAddress:       string;
  ticker:            string;
  logoUrl?:          string;
  /** If set, the quote token is an xStock (Token-2022) rather than SOL */
  stockSymbol?:      string;
  /** Token-2022 mint address for the xStock quote token */
  quoteMintAddress?: string;
  /** Décimales connues de la monnaie de paire (DOGE : 8), utilisées même sans compte de ce token */
  quoteDecimalsHint?: number;
  /** « Chill ton sac » : post du détenteur (+0,3 % de frais, dont 40 % au détenteur) */
  refPost?:          string;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function openWalletModal() {
  window.dispatchEvent(new CustomEvent("open-wallet-connect"));
}

// ── Paiement en SOL (DSOL-20) ─────────────────────────────────────────────────

type ConvQuote = { outAmount: string; minOut: string };

/** Prix de la conversion SOL <-> monnaie de paire (DOGE, PEPE), sans frais OM. */
async function convertQuote(dir: "toDoge" | "toSol", amount: number, slippageBps: number, mint: string = DOGE_MINT): Promise<ConvQuote> {
  const r = await fetch("/api/launchpad/dsol-convert", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dir, amount: String(Math.floor(amount)), slippageBps, quoteOnly: true, mint }),
  });
  const j = await r.json().catch(() => ({})) as ConvQuote & { error?: string };
  if (!r.ok) throw new Error(j.error ?? "No quote available");
  return j;
}

/** GET JSON avec 3 essais (0,8 s puis 1,6 s d'attente) : le RPC Solana saturé ne fait plus échouer l'affichage du solde. */
async function getJsonRetry<T>(url: string): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) return (await r.json()) as T;
      if (r.status < 500 || i >= 2) throw new Error(`HTTP ${r.status}`);
    } catch (e) { if (i >= 2) throw e; }
    await new Promise((res) => setTimeout(res, 800 * 2 ** i));
  }
}

/** Solde brut de la monnaie de paire (DOGE par défaut). */
async function dogeRaw(wallet: string, mint: string = DOGE_MINT): Promise<number> {
  const r = await fetch(`/api/solana/balance?wallet=${wallet}&mint=${mint}`, { cache: "no-store" });
  const d = r.ok ? await r.json() as { raw?: number } : null;
  return d?.raw ?? 0;
}

/** Attend que le solde DOGE monte au-dessus de `before` (transaction confirmée) ; renvoie le DOGE reçu ou 0. */
async function waitDogeIn(wallet: string, before: number, mint: string = DOGE_MINT): Promise<number> {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const now = await dogeRaw(wallet, mint).catch(() => before);
    if (now > before) return now - before;
  }
  return 0;
}

/** Signe et envoie une transaction (versionnée ou ancienne) avec le wallet injecté. */
async function signSend(provider: NonNullable<ReturnType<typeof getProviderByType>>, raw: Uint8Array, wallet: string): Promise<string> {
  const rpc = browserRpc();
  let tx: VersionedTransaction | Transaction;
  try { tx = VersionedTransaction.deserialize(raw); } catch { const t = Transaction.from(raw); t.feePayer = new PublicKey(wallet); tx = t; }
  if (provider.signAndSendTransaction) return (await provider.signAndSendTransaction(tx, { skipPreflight: false, maxRetries: 3 })).signature;
  if (!provider.signTransaction) throw new Error("Wallet does not support signing");
  const { Connection } = await import("@solana/web3.js");
  const conn = new Connection(rpc, "confirmed");
  const signed = await provider.signTransaction(tx);
  return conn.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 3 });
}

// ── Component ─────────────────────────────────────────────────────────────────

/** Mauvais réseau : on le dit. La vérification est dans un composant à part, sinon changer de wallet faisait planter la page. */
export function TokenSwapDBC(props: Props) {
  const { tr } = useT();
  const { selectedChain, isAuthenticated } = useAuth();

  // Solana tokens require a Solana wallet
  if (isAuthenticated && selectedChain !== "solana") {
    return (
      <div className="rounded-2xl border border-dashed border-border px-5 py-8 text-center space-y-3">
        <p className="text-sm font-semibold text-foreground">{tr("Solana wallet required")}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          <Rich>{tr("This token runs on Solana.<br/>Connect a Solana wallet (Phantom, Solflare…) to trade.")}</Rich>
        </p>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-xs font-semibold text-up hover:bg-emerald-500/20 transition-colors"
        >
          {tr("Switch wallet")}
        </button>
      </div>
    );
  }

  return <SwapForm {...props} />;
}

function SwapForm({ poolAddress, mintAddress, ticker, logoUrl, stockSymbol, quoteMintAddress, quoteDecimalsHint, refPost }: Props) {
  const { tr, lang } = useT();
  const loc = LOCALES[lang];
  const isXStock = Boolean(stockSymbol && quoteMintAddress);
  const { walletAddress, walletType, selectedChain, isAuthenticated } = useAuth();

  const [direction,    setDirection]    = useState<Direction>("buy");
  const [amount,       setAmount]       = useState("");
  const [slippageBps,  setSlippageBps]  = useState(100);
  const [showSlip,     setShowSlip]     = useState(false);
  const [activePct,    setActivePct]    = useState<number | null>(null);

  const [solBalance,    setSolBalance]   = useState<number | null>(null);  // lamports (always needed for TX fees)
  const [quoteBalance,  setQuoteBalance] = useState<number | null>(null);  // raw units, xStock quote (when isXStock)
  const [quoteDecimals, setQuoteDecimals] = useState(quoteDecimalsHint ?? 6);                   // xStock decimals (typically 6)
  const [tokBalance,   setTokBalance]   = useState<number | null>(null);  // raw units
  const [tokDecimals,  setTokDecimals]  = useState(6);                    // dynamic from balance API
  const [estimatedOut, setEstimatedOut] = useState<number | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError,   setQuoteError]   = useState(false);
  const [swapping,     setSwapping]     = useState(false);
  const [error,        setError]        = useState<string | null>(null);
  const [txSig,        setTxSig]        = useState<string | null>(null);
  const [spinning,     setSpinning]     = useState(false);
  const [omeroEarned,  setOmeroEarned]  = useState<number | null>(null);

  // ── Pool graduation progress ─────────────────────────────────────────────────
  const [poolProgress, setPoolProgress] = useState<{
    solRaised: number; gradThresholdSol: number; progressPct: number; graduated: boolean;
  } | null>(null);

  // quoteReady: true if the last quote fetch succeeded and the amount hasn't changed since
  const [quoteReady,   setQuoteReady]   = useState(false);
  const debounceRef    = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBuy = direction === "buy";

  // DSOL-20 (paire DOGE) : payer ou recevoir en SOL. Le SOL est converti en DOGE (sans frais OM),
  // puis le pool prend ses frais créateur et plateforme en DOGE comme d'habitude.
  // Même chose pour PEPE (CLT n'a pas de route en SOL pour l'instant)
  const pairQ = pairQuoteByMint(quoteMintAddress);
  const isDoge = !!pairQ?.solRoute;
  const QM = pairQ?.mint ?? DOGE_MINT;
  const QS = pairQ?.symbol ?? "DOGE";
  const [viaSol,  setViaSol]  = useState(false);
  const [stepMsg, setStepMsg] = useState<string | null>(null);
  const useSol = isDoge && viaSol;

  // ── Balances ────────────────────────────────────────────────────────────────

  const fetchBalances = useCallback(() => {
    if (!walletAddress) {
      setSolBalance(null); setTokBalance(null); setQuoteBalance(null); return;
    }

    // SOL balance, always needed for TX fees (3 essais avant d'abandonner)
    getJsonRetry<{ lamports: number }>(`/api/solana/balance?wallet=${walletAddress}`)
      .then((d) => setSolBalance(d.lamports))
      .catch(() => setSolBalance(null));

    // Base token balance
    getJsonRetry<{ raw: number; decimals: number }>(`/api/solana/balance?wallet=${walletAddress}&mint=${mintAddress}`)
      .then((d) => {
        setTokBalance(d.raw);
        if (d.raw > 0 && d.decimals != null) setTokDecimals(d.decimals);
      })
      .catch(() => setTokBalance(null));

    // xStock quote token balance (Token-2022)
    if (isXStock && quoteMintAddress) {
      getJsonRetry<{ raw: number; decimals: number }>(`/api/solana/balance?wallet=${walletAddress}&mint=${quoteMintAddress}`)
        .then((d) => {
          setQuoteBalance(d.raw);
          if (d.raw > 0 && d.decimals != null) setQuoteDecimals(d.decimals);
        })
        .catch(() => setQuoteBalance(null));
    }
  }, [walletAddress, mintAddress, isXStock, quoteMintAddress]);

  // Soldes lus tout de suite, puis toutes les 20 s tant que la page est visible (un dépôt de SOL apparaît sans recharger)
  useEffect(() => {
    fetchBalances();
    if (!walletAddress) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") fetchBalances(); }, 20_000);
    return () => clearInterval(id);
  }, [walletAddress, fetchBalances]);

  // ── Pool progress ────────────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    const fetchProgress = () => {
      // Pass quoteDecimals so the API divides by the correct power of 10:
      // 9 for SOL pools (default), 6 for xStock (Token-2022), DOGE 8, PEPE 4, CLT 9 (paires spéciales)
      const qd = pairQ ? pairQ.decimals : isXStock ? 6 : 9;
      fetch(`/api/launchpad/dbc-pool-state?poolAddress=${encodeURIComponent(poolAddress)}&quoteDecimals=${qd}`)
        .then(r => r.ok ? r.json() : null)
        .then((d: { solRaised: number; gradThresholdSol: number; progressPct: number; graduated: boolean } | null) => {
          if (!cancelled && d && d.gradThresholdSol > 0) setPoolProgress(d);
        })
        .catch(() => { /* non-fatal */ });
    };
    fetchProgress();
    const interval = setInterval(fetchProgress, 30_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [poolAddress]);

  // ── Quote ────────────────────────────────────────────────────────────────────
  // Only fetches the estimated output, the actual tx is always built fresh at swap time.

  const fetchQuote = useCallback(async (amt: string, slip: number, dir: Direction) => {
    const parsed = parseFloat(amt);
    if (!parsed || parsed <= 0 || isNaN(parsed) || !walletAddress) {
      setEstimatedOut(null);
      setQuoteReady(false);
      return;
    }

    let amountIn = dir === "buy"
      ? isXStock && !useSol
        ? Math.round(parsed * Math.pow(10, quoteDecimals))   // xStock quote units
        : Math.round(parsed * 1e9)                            // SOL lamports
      : Math.round(parsed * Math.pow(10, tokDecimals));

    if (amountIn < 1) { setEstimatedOut(null); setQuoteReady(false); return; }

    setQuoteLoading(true);
    setQuoteError(false);
    setTxSig(null);
    setError(null);

    try {
      // Achat en SOL : on compte avec le DOGE minimum garanti par la conversion
      if (useSol && dir === "buy") {
        const cq = await convertQuote("toDoge", amountIn, slip, QM);
        amountIn = Number(cq.minOut);
        if (!(amountIn >= 1)) throw new Error("no quote");
      }
      const res = await fetch("/api/launchpad/dbc-swap", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          poolAddress,
          mintAddress,
          walletAddress,
          amountIn,
          slippageBps: slip,
          swapBaseForQuote: dir === "sell",
          ref: refPost,
          quoteMint: quoteMintAddress ?? "So11111111111111111111111111111111111111112",
        }),
      });
      if (!res.ok) {
        const { error: msg } = await res.json() as { error?: string };
        throw new Error(msg ?? tr("Quote failed"));
      }
      const data = await res.json() as { estimatedOut: number };
      // Vente vers SOL : le DOGE reçu est ensuite converti en SOL
      if (useSol && dir === "sell" && data.estimatedOut > 0) {
        const cq = await convertQuote("toSol", data.estimatedOut, slip, QM);
        data.estimatedOut = Number(cq.outAmount);
      }
      setEstimatedOut(data.estimatedOut ?? null);
      setQuoteReady(true);
    } catch {
      setEstimatedOut(null);
      setQuoteReady(false);
      setQuoteError(true);
    } finally {
      setQuoteLoading(false);
    }
  }, [poolAddress, mintAddress, walletAddress, tokDecimals, isXStock, quoteDecimals, useSol, QM]);

  useEffect(() => {
    setQuoteReady(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void fetchQuote(amount, slippageBps, direction), 500);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [amount, slippageBps, direction, fetchQuote]);

  // ── Toggle direction ─────────────────────────────────────────────────────────

  const switchDirection = (d: Direction) => {
    if (d === direction) return;
    setSpinning(true);
    setTimeout(() => setSpinning(false), 400);
    setDirection(d);
    setAmount("");
    setActivePct(null);
    setEstimatedOut(null);
    setQuoteReady(false);
    setQuoteError(false); // ← reset sinon "No quote available" reste affiché
    setError(null);
    setTxSig(null);
  };

  const toggleDirection = () => switchDirection(direction === "buy" ? "sell" : "buy");

  // ── Swap ─────────────────────────────────────────────────────────────────────
  // Always builds a fresh transaction at click time to avoid stale blockhash.

  const handleSwap = async () => {
    if (useSol) return handleSwapViaSol();
    if (!quoteReady || !walletAddress || !walletType) return;
    const provider = getProviderByType(walletType);

    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) return;

    // Balance check
    if (isBuy) {
      if (isXStock) {
        // Quote is xStock, check xStock balance (SOL is always available for TX fees separately)
        const neededRaw = Math.round(parsed * Math.pow(10, quoteDecimals));
        if (quoteBalance !== null && neededRaw > quoteBalance) {
          setError(tr("Insufficient {symbol} balance", { symbol: stockSymbol ?? "" }));
          return;
        }
      } else {
        const neededLamports = Math.round(parsed * 1e9) + 2_000_000; // +0.002 SOL for fees
        if (solBalance !== null && neededLamports > solBalance) {
          setError(tr("Insufficient SOL balance"));
          return;
        }
      }
    } else {
      const neededRaw = Math.round(parsed * Math.pow(10, tokDecimals));
      if (tokBalance !== null && neededRaw > tokBalance) {
        setError(tr("Insufficient {symbol} balance", { symbol: ticker }));
        return;
      }
    }

    setSwapping(true);
    setError(null);
    setTxSig(null);

    try {
      // Fresh transaction with a new blockhash, avoids expiry if user waited
      const amountIn = isBuy
        ? isXStock
          ? Math.round(parsed * Math.pow(10, quoteDecimals))  // xStock quote units
          : Math.round(parsed * 1e9)                           // SOL lamports
        : Math.round(parsed * Math.pow(10, tokDecimals));

      const swapRes = await fetch("/api/launchpad/dbc-swap", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          poolAddress,
          mintAddress,
          walletAddress,
          amountIn,
          slippageBps,
          swapBaseForQuote: !isBuy,
          ref: refPost,
          quoteMint: quoteMintAddress ?? "So11111111111111111111111111111111111111112",
        }),
      });

      if (!swapRes.ok) {
        const { error: msg } = await swapRes.json() as { error?: string };
        throw new Error(msg ?? tr("Failed to build transaction"));
      }

      const { txBase64 } = await swapRes.json() as { txBase64: string };
      const rawBytes = Buffer.from(txBase64, "base64");
      let signature: string;

      // Pas de wallet injecté (mobile) : signature par lien profond ou ouverture dans le wallet.
      // Au retour, /phantom-callback enregistre la transaction (mêmes appels que ci-dessous).
      if (!provider) {
        const SOL = "So11111111111111111111111111111111111111112";
        await signWithoutProvider(walletType, walletAddress, rawBytes, {
          returnTo: currentPath(),
          records: [
            ...(refPost ? [{ url: "/api/swap/record", sigField: "signature", body: { inputMint: isBuy ? SOL : mintAddress, outputMint: isBuy ? mintAddress : SOL, ref: refPost } }] : []),
            { url: "/api/launchpad/dbc-swap/confirm", sigField: "txSignature", body: { poolAddress } },
            ...(isBuy ? [{ url: "/api/launchpad/dbc-swap/reward", sigField: "txSignature", body: { walletAddress, poolAddress } }] : []),
          ],
        });
        return;
      }

      try {
        const vtx = VersionedTransaction.deserialize(rawBytes);
        if (provider.signAndSendTransaction) {
          const r = await provider.signAndSendTransaction(vtx, { skipPreflight: false, maxRetries: 3 });
          signature = r.signature;
        } else if (provider.signTransaction) {
          const signed = await provider.signTransaction(vtx);
          const { Connection } = await import("@solana/web3.js");
          const conn = new Connection(browserRpc(), "confirmed");
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          signature = await conn.sendRawTransaction((signed as any).serialize(), { skipPreflight: false, maxRetries: 3 });
        } else throw new Error(tr("Wallet does not support signing"));
      } catch {
        const tx = Transaction.from(rawBytes);
        tx.feePayer = new PublicKey(walletAddress);
        if (provider.signAndSendTransaction) {
          const r = await provider.signAndSendTransaction(tx, { skipPreflight: false, maxRetries: 3 });
          signature = r.signature;
        } else if (provider.signTransaction) {
          const { Connection } = await import("@solana/web3.js");
          const conn = new Connection(browserRpc(), "confirmed");
          const { blockhash } = await conn.getLatestBlockhash("confirmed");
          tx.recentBlockhash = blockhash;
          const signed = await provider.signTransaction(tx);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          signature = await conn.sendRawTransaction((signed as any).serialize(), { skipPreflight: false, maxRetries: 3 });
        } else throw new Error(tr("Wallet does not support signing"));
      }

      setTxSig(signature!);
      // « Chill ton sac » : le serveur relit la transaction et enregistre la part du détenteur
      if (refPost) {
        const sigRef = signature!;
        void (async () => {
          for (let i = 0; i < 6; i++) {
            await new Promise((r) => setTimeout(r, 2500 + i * 1500));
            const r = await fetch("/api/swap/record", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ signature: sigRef, inputMint: isBuy ? "So11111111111111111111111111111111111111112" : mintAddress, outputMint: isBuy ? mintAddress : "So11111111111111111111111111111111111111112", ref: refPost }) }).catch(() => null);
            if (r && r.status !== 404) break;
          }
        })();
      }
      setAmount("");
      setActivePct(null);
      setEstimatedOut(null);
      setQuoteReady(false);
      setTimeout(() => fetchBalances(), 2000);

      // Reward OMERO for buy swaps (fire-and-forget, errors don't affect UX)
      // Achats ET ventes : le serveur relit la transaction (quelques essais, le temps qu'elle soit visible),
      // mémorise le trade (votes du hackathon) et verse les gains du parrain / du post sur les achats.
      void (async () => {
        for (let i = 0; i < 5; i++) {
          if (i > 0) await new Promise((r) => setTimeout(r, 3000));
          const r = await fetch("/api/launchpad/dbc-swap/confirm", { keepalive: true,
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ txSignature: signature, poolAddress }),
          }).catch(() => null);
          if (r && r.status !== 404 && r.status !== 503) {
            if (r.ok) window.dispatchEvent(new CustomEvent("om-trade-recorded", { detail: { mint: mintAddress } }));
            break;
          }
        }
      })();
      if (isBuy) {
        void (async () => {
          // La tx peut ne pas être encore visible : on réessaie quelques fois
          for (let i = 0; i < 5; i++) {
            await new Promise((r) => setTimeout(r, 3000));
            const r = await fetch("/api/launchpad/dbc-swap/reward", {
              method:  "POST",
              headers: { "Content-Type": "application/json" },
              body:    JSON.stringify({ txSignature: signature, walletAddress, poolAddress }),
            }).catch(() => null);
            if (r && r.status !== 404 && r.status !== 503) return r.ok ? r.json() : null;
          }
          return null;
        })()
          .then((d: { omeroAwarded?: number } | null) => {
            if (d?.omeroAwarded && d.omeroAwarded > 0) {
              // Small toast-like state to show reward
              setOmeroEarned(d.omeroAwarded);
              setTimeout(() => setOmeroEarned(null), 5000);
            }
          })
          .catch(() => { /* ignore, reward is best-effort */ });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : tr("Swap failed");
      setError(
        msg.toLowerCase().includes("reject") || msg.toLowerCase().includes("cancel")
          ? tr("Transaction cancelled")
          : msg,
      );
    } finally {
      setSwapping(false);
    }
  };

  // ── Achat / vente en SOL (DSOL-20) : deux signatures ──────────────────────────
  // Achat : SOL -> DOGE, puis DOGE -> token. Vente : token -> DOGE, puis DOGE -> SOL.
  // Les frais créateur et plateforme sont pris en DOGE par le pool, la conversion n'a pas de frais OM.

  const handleSwapViaSol = async () => {
    if (!quoteReady || !walletAddress || !walletType) return;
    const provider = getProviderByType(walletType);
    if (!provider) { setError(tr("Paying in SOL needs your wallet app or extension. Pay in {q} instead.", { q: QS })); return; }
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) return;

    if (isBuy) {
      const need = Math.round(parsed * 1e9) + 4_000_000; // deux transactions
      if (solBalance !== null && need > solBalance) { setError(tr("Insufficient SOL balance")); return; }
    } else {
      const need = Math.round(parsed * Math.pow(10, tokDecimals));
      if (tokBalance !== null && need > tokBalance) { setError(tr("Insufficient {symbol} balance", { symbol: ticker })); return; }
    }

    setSwapping(true); setError(null); setTxSig(null);
    const post = async (url: string, body: object) => {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({})) as { error?: string; tx?: string; txBase64?: string };
      if (!r.ok) throw new Error(j.error ?? tr("Failed to build transaction"));
      return j;
    };
    const dbc = (amountIn: number, sell: boolean) => post("/api/launchpad/dbc-swap", {
      poolAddress, mintAddress, walletAddress, amountIn, slippageBps, swapBaseForQuote: sell, quoteMint: QM,
    });

    try {
      let tradeSig: string;
      let lastSig: string;
      const before = await dogeRaw(walletAddress, QM);
      if (isBuy) {
        setStepMsg(tr("Step 1/2: SOL to {q}", { q: QS }));
        const c = await post("/api/launchpad/dsol-convert", { dir: "toDoge", amount: String(Math.round(parsed * 1e9)), slippageBps, mint: QM });
        await signSend(provider, Buffer.from(c.tx!, "base64"), walletAddress);
        const got = await waitDogeIn(walletAddress, before, QM);
        if (!got) throw new Error(tr("Your {q} is on its way. Finish the purchase by paying in {q}.", { q: QS }));
        setStepMsg(tr("Step 2/2: {q} to {ticker}", { q: QS, ticker }));
        const b = await dbc(got, false);
        tradeSig = lastSig = await signSend(provider, Buffer.from(b.txBase64!, "base64"), walletAddress);
      } else {
        setStepMsg(tr("Step 1/2: {ticker} to {q}", { ticker, q: QS }));
        const b = await dbc(Math.round(parsed * Math.pow(10, tokDecimals)), true);
        tradeSig = lastSig = await signSend(provider, Buffer.from(b.txBase64!, "base64"), walletAddress);
        const got = await waitDogeIn(walletAddress, before, QM);
        if (!got) throw new Error(tr("Sold for {q}. Your {q} will show up in your wallet shortly.", { q: QS }));
        setStepMsg(tr("Step 2/2: {q} to SOL", { q: QS }));
        const c = await post("/api/launchpad/dsol-convert", { dir: "toSol", amount: String(got), slippageBps, mint: QM });
        lastSig = await signSend(provider, Buffer.from(c.tx!, "base64"), walletAddress);
      }

      setTxSig(lastSig);
      setAmount(""); setActivePct(null); setEstimatedOut(null); setQuoteReady(false);
      setTimeout(() => fetchBalances(), 2000);

      // Comme un achat ou une vente en DOGE : enregistrement du trade et récompense OMERO sur les achats
      const sig = tradeSig;
      void (async () => {
        for (let i = 0; i < 5; i++) {
          if (i > 0) await new Promise((r) => setTimeout(r, 3000));
          const r = await fetch("/api/launchpad/dbc-swap/confirm", { keepalive: true, method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ txSignature: sig, poolAddress }) }).catch(() => null);
          if (r && r.status !== 404 && r.status !== 503) { if (r.ok) window.dispatchEvent(new CustomEvent("om-trade-recorded", { detail: { mint: mintAddress } })); break; }
        }
      })();
      if (isBuy) {
        void (async () => {
          for (let i = 0; i < 5; i++) {
            await new Promise((r) => setTimeout(r, 3000));
            const r = await fetch("/api/launchpad/dbc-swap/reward", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ txSignature: sig, walletAddress, poolAddress }) }).catch(() => null);
            if (r && r.status !== 404 && r.status !== 503) {
              const d = r.ok ? await r.json().catch(() => null) as { omeroAwarded?: number } | null : null;
              if (d?.omeroAwarded && d.omeroAwarded > 0) { setOmeroEarned(d.omeroAwarded); setTimeout(() => setOmeroEarned(null), 5000); }
              return;
            }
          }
        })();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : tr("Swap failed");
      setError(/reject|cancel/i.test(msg) ? tr("Transaction cancelled") : msg);
      setTimeout(() => fetchBalances(), 2000);
    } finally {
      setSwapping(false); setStepMsg(null);
    }
  };

  // ── Derived ──────────────────────────────────────────────────────────────────

  // Quote token label + balance display
  const quoteLabel = isXStock ? (stockSymbol ?? "xStock") : "SOL";
  const activeBalanceFmt = isBuy
    ? isXStock && !useSol
      ? (quoteBalance !== null ? `${(quoteBalance / Math.pow(10, quoteDecimals)).toFixed(4)} ${quoteLabel}` : "-")
      : (solBalance  !== null ? `${(solBalance  / 1e9).toFixed(4)} SOL` : "-")
    : (tokBalance !== null ? `${fmtTokens(tokBalance, tokDecimals, loc)} ${ticker}` : "-");

  const outFormatted = estimatedOut != null && estimatedOut > 0
    ? isBuy
      ? `~${fmtTokens(estimatedOut, tokDecimals, loc)} ${ticker}`
      : isXStock && !useSol
        ? `~${(estimatedOut / Math.pow(10, quoteDecimals)).toFixed(4)} ${quoteLabel}`
        : `~${fmtSol(estimatedOut)} SOL`
    : "";

  const ctaLabel = !amount
    ? tr("Enter an amount")
    : isBuy ? tr("Buy ${ticker}", { ticker }) : tr("Sell ${ticker}", { ticker });

  // ── Render ───────────────────────────────────────────────────────────────────

  const TokenBadge = () => (
    <div className="flex items-center gap-2 bg-black/5 dark:bg-white/10 rounded-full px-3 py-1.5">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt={ticker} className="size-5 rounded-full object-cover" />
      ) : (
        <div className="size-5 rounded-full bg-foreground/70 flex items-center justify-center text-[8px] font-bold text-white">
          {ticker.slice(0, 1)}
        </div>
      )}
      <span className="text-[13px] font-semibold text-foreground">{ticker}</span>
    </div>
  );

  /** Renders SOL badge for SOL pools, xStock badge for xStock pools */
  const QuoteBadge = () => isXStock ? (
    <div className="flex items-center gap-2 bg-black/5 dark:bg-white/10 rounded-full px-3 py-1.5">
      {stockSymbol ? (
        <XStockIcon symbol={stockSymbol} size={20} />
      ) : (
        <div className="size-5 rounded-full bg-blue-500/80 flex items-center justify-center text-[8px] font-bold text-white">
          X
        </div>
      )}
      <span className="text-[13px] font-semibold text-foreground">{quoteLabel}</span>
    </div>
  ) : (
    <div className="flex items-center gap-2 bg-black/5 dark:bg-white/10 rounded-full px-3 py-1.5">
      <SolanaMark className="size-[18px] text-foreground" />
      <span className="text-[13px] font-semibold text-foreground">SOL</span>
    </div>
  );

  const payLabel = isBuy ? (useSol ? "SOL" : quoteLabel) : ticker;

  return (
    <div>

      <div className="space-y-3">

        {/* ── Buy / Sell ── */}
        <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
          {(["buy", "sell"] as Direction[]).map(d => (
            <button
              key={d}
              onClick={() => switchDirection(d)}
              className={`rounded-full py-2.5 text-[14px] font-bold capitalize transition-colors ${
                direction === d
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {d === "buy" ? tr("Buy") : tr("Sell")}
            </button>
          ))}
        </div>

        {/* ── Montant ── */}
        <div className="flex flex-col items-center pb-1 pt-5">
          <div className="flex w-full items-baseline justify-center gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={e => { setAmount(e.target.value.replace(",", ".").replace(/[^0-9.]/g, "")); setActivePct(null); }}
              placeholder="0"
              style={{ width: `${Math.max(1, (amount || "0").length) * 0.62 + 0.1}em` }}
              className="num min-w-0 max-w-[70%] bg-transparent text-center text-[52px] font-bold leading-none tracking-tight text-foreground outline-none placeholder:text-muted-foreground/40"
            />
            <span className="text-[26px] font-bold text-muted-foreground">{payLabel}</span>
          </div>
          <div className="mt-3 flex h-6 items-center text-sm text-muted-foreground">
            {quoteLoading ? (
              <Mirage className="size-4" />
            ) : quoteError ? (
              <span>{tr("No quote available")}</span>
            ) : outFormatted ? (
              <span>{tr("You receive")} <span className="num font-semibold text-foreground">{outFormatted}</span></span>
            ) : (
              <span>{amount ? "" : tr("Enter an amount")}</span>
            )}
          </div>
        </div>

        {/* ── Payer avec ── */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={toggleDirection}
            className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
            style={{ transform: spinning ? "scale(0.96)" : "none", transition: "transform 0.2s ease" }}
            title={tr("Switch buy / sell")}
          >
            {isBuy ? tr("Pay with") : tr("Sell")}
            <span className="flex items-center gap-1.5 font-semibold text-foreground">
              {isBuy ? (isXStock && !useSol
                ? (stockSymbol ? <XStockIcon symbol={stockSymbol} size={16} /> : null)
                : <SolanaMark className="size-4 text-foreground" />)
                // eslint-disable-next-line @next/next/no-img-element
                : (logoUrl ? <img src={logoUrl} alt="" className="size-4 rounded-full object-cover" /> : null)}
              {walletAddress ? activeBalanceFmt : payLabel}
            </span>
            <ArrowUpDown className="size-3.5" />
          </button>
        </div>

        {/* ── DSOL-20 : payer / recevoir en DOGE ou en SOL ── */}
        {isDoge && (
          <div className="flex items-center justify-center gap-2">
            <span className="text-[11px] text-muted-foreground">{isBuy ? tr("Pay in") : tr("Receive in")}</span>
            <div className="flex gap-1 rounded-full bg-muted p-0.5">
              {[false, true].map((sol) => (
                <button
                  key={String(sol)}
                  type="button"
                  disabled={swapping}
                  onClick={() => { setViaSol(sol); setAmount(""); setActivePct(null); setEstimatedOut(null); setQuoteReady(false); setQuoteError(false); setError(null); }}
                  className={`flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${
                    viaSol === sol ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {sol ? <SolanaMark className="size-3.5" />
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img src={pairQ?.logo ?? "/chains/dogecoin.png"} alt="" className="size-3.5 rounded-full object-cover" />}
                  {sol ? "SOL" : QS}
                </button>
              ))}
            </div>
          </div>
        )}
        {useSol && (
          <p className="px-2 text-center text-[11px] leading-snug text-muted-foreground">
            {isBuy ? tr("Your SOL is converted to {q} first. Two signatures. Fees are paid in {q}.", { q: QS })
                   : tr("You get {q} first, then it is converted to SOL. Two signatures. Fees are paid in {q}.", { q: QS })}
          </p>
        )}

        {/* ── % ── */}
        <div className="grid grid-cols-4 gap-2">
          {PCT_SHORTCUTS.map(pct => (
            <button
              key={pct}
              onClick={() => {
                setActivePct(pct);
                let base: number;
                if (isBuy) {
                  if (isXStock && !useSol) {
                    base = (quoteBalance ?? 0) / Math.pow(10, quoteDecimals);
                  } else {
                    base = (solBalance ?? 0) / 1e9;
                  }
                } else {
                  base = (tokBalance ?? 0) / Math.pow(10, tokDecimals);
                }
                // For SOL 100%, leave 0.002 SOL for fees; xStock has no fee buffer needed
                const effective = (useSol && isBuy && pct === 100) ? Math.max(0, base - 0.004)
                  : (!isXStock && isBuy && pct === 100) ? Math.max(0, base - 0.002) : base;
                setAmount(((effective * pct) / 100).toFixed(isBuy ? 4 : 2));
              }}
              className={`rounded-full py-2.5 text-[13px] font-semibold transition-colors ${
                activePct === pct ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {pct === 100 ? tr("Max") : `${pct}%`}
            </button>
          ))}
        </div>

        {/* ── Pavé numérique ── */}
        <SwapKeypad value={amount} onChange={(v) => { setAmount(v); setActivePct(null); }} maxDecimals={isBuy ? 4 : 2} />

        {/* ── Slippage ── */}
        <div className="flex items-center justify-between px-1 pt-1">
          <span className="text-[12px] text-muted-foreground">{tr("Slippage")}</span>
          <button
            onClick={() => setShowSlip(s => !s)}
            className="flex items-center gap-1.5 bg-muted/50 hover:bg-muted rounded-full px-3 py-1 transition-colors"
          >
            <span className="text-[12px] font-medium text-foreground/70">
              {SLIP_OPTIONS.find(o => o.bps === slippageBps)?.label ?? "1%"}
            </span>
            <Settings2 className="size-3 text-muted-foreground" />
            <span className="text-[12px] text-muted-foreground">{tr("Adjust")}</span>
          </button>
        </div>

        {showSlip && (
          <div className="flex gap-2 px-1">
            {SLIP_OPTIONS.map(opt => (
              <button
                key={opt.bps}
                onClick={() => { setSlippageBps(opt.bps); setShowSlip(false); }}
                className={`flex-1 py-1.5 rounded-full text-[12px] font-bold transition-colors border ${
                  slippageBps === opt.bps
                    ? "bg-foreground border-foreground text-background"
                    : "bg-muted/40 border-border text-muted-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* ── Error ── */}
        {error && <p className="text-[11px] text-red-400 text-center">{tr(error)}</p>}

        {/* ── Success ── */}
        {txSig && (
          <div className="space-y-1">
            <a
              href={`https://solscan.io/tx/${txSig}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 text-[11px] text-up hover:underline"
            >
              <CheckCircle2 className="size-3.5" />
              {tr("Swap confirmed, View on Solscan")}
            </a>
            {omeroEarned != null && omeroEarned > 0 && (
              <div className="flex items-center justify-center gap-1.5 animate-pulse">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/octo-coin.png" alt="OMERO" className="size-4 rounded-full object-cover" />
                <span className="text-[11px] font-semibold text-foreground">
                  {tr("+{amount} OMERO earned", { amount: omeroEarned.toLocaleString(loc) })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* ── CTA ── */}
        {!isAuthenticated ? (
          <button
            onClick={openWalletModal}
            className="mt-1 w-full rounded-2xl bg-foreground py-4 text-[16px] font-bold text-background transition-opacity hover:opacity-90"
          >
            {tr("Connect wallet")}
          </button>
        ) : (
          <button
            onClick={() => void handleSwap()}
            disabled={!quoteReady || swapping || quoteLoading}
            className={`mt-1 w-full rounded-2xl py-4 text-[16px] font-bold transition-colors ${
              !quoteReady || swapping || quoteLoading
                ? "bg-muted text-muted-foreground cursor-not-allowed"
                : isBuy
                  ? "bg-foreground text-background hover:opacity-90"
                  : "bg-foreground text-background hover:opacity-90"
            }`}
          >
            {swapping ? (
              <span className="flex items-center justify-center gap-2">
                <Mirage className="size-4" />
                {stepMsg ?? (isBuy ? tr("Buying…") : tr("Selling…"))}
              </span>
            ) : ctaLabel}
          </button>
        )}

        {/* ── Graduation progress bar ── */}
        {poolProgress && !poolProgress.graduated && (
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground/60 font-medium">{tr("Bonding curve")}</span>
              <span className="text-[10px] text-muted-foreground/60 font-medium tabular-nums">
                {poolProgress.solRaised.toFixed(2)} / {poolProgress.gradThresholdSol.toFixed(0)} {quoteLabel}
                <span className="ml-1 text-foreground font-semibold">{poolProgress.progressPct.toFixed(1)}%</span>
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-foreground to-foreground/70 transition-all duration-700"
                style={{ width: `${Math.min(100, poolProgress.progressPct)}%` }}
              />
            </div>
          </div>
        )}
        {poolProgress?.graduated && (
          <p className="text-[10px] text-center text-indigo-400 font-semibold pt-1">{tr("Graduated to DAMM")}</p>
        )}

      </div>
    </div>
  );
}
