"use client";

/**
 * Boîte d'achat / vente OM (Solana) pour n'importe quel token : itinéraire Jupiter, frais OM affichés avant de signer,
 * minimum reçu garanti par le slippage. Le portefeuille de l'utilisateur est le seul à signer.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, Settings2, X } from "lucide-react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { usePathname } from "next/navigation";
import { AuraInfo } from "@/components/shared/aura-info";
import { AURA_MINT } from "@/lib/aura";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { SOL_MINT, USDC_MINT, USDT_MINT, WARREN_BASE_MINT } from "@/lib/swap/mints";
import { executeSwap, fromRaw, toRaw } from "@/lib/swap/client";
import { Mirage } from "@/components/shared/mirage";

type Token = { mint: string; decimals: number; symbol: string; name: string; logo: string | null; price: number | null; om_id: string | null; fee_bps: number };
type Balances = { token: string; sol: string; usdc: string; usdt?: string; warren?: string } | null;
type Quote = { inAmount: string; outAmount: string; minOut: string; feeBps: number; feeMint: string | null; priceImpactPct: number | null; route: string[]; refBps?: number; ref?: string | null };

const BASES = { SOL: { mint: SOL_MINT, decimals: 9, logo: "/solana.png" }, USDC: { mint: USDC_MINT, decimals: 6, logo: "/usdc-coin.png" }, USDT: { mint: USDT_MINT, decimals: 6, logo: "/usdt-coin.png" }, WARREN: { mint: WARREN_BASE_MINT, decimals: 6, logo: "/warren.png" } } as const;
type Base = keyof typeof BASES;
const SLIPS = [50, 100, 300];
const SOL_RESERVE = 10_000_000n; // 0,01 SOL gardé pour les frais réseau

function fmt(n: number, max = 6): string {
  if (!Number.isFinite(n)) return "0";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return n.toPrecision(Math.min(max, 4)).replace(/\.?0+$/, "");
}

export function SwapBox({ mint, onSwapped, initialSide = "buy", refPost }: { mint: string; onSwapped?: (sig: string) => void; initialSide?: "buy" | "sell"; refPost?: string }) {
  const { tr } = useT();
  // $AURA sert à jouer, pas à investir : on « recharge » ou on « convertit », et la règle est rappelée ici, partout où la boîte s'ouvre
  const aura = mint === AURA_MINT;
  const path = usePathname() ?? "";
  const { walletAddress, walletType, isAuthenticated } = useAuth();
  const solWallet = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");

  const [token, setToken] = useState<Token | null>(null);
  const [bal, setBal] = useState<Balances>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [balFailed, setBalFailed] = useState(false);
  const [side, setSide] = useState<"buy" | "sell">(initialSide);
  const [base, setBase] = useState<Base>("SOL");
  useEffect(() => { if (BASES[base].mint === mint) setBase("SOL"); }, [base, mint]);
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState(100);
  const [showSlip, setShowSlip] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [qErr, setQErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  // Infos du token : si le réseau Solana est saturé, on réessaie (1 s, 2 s, 4 s) au lieu d'afficher une erreur tout de suite
  const loadToken = useCallback(async () => {
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(`/api/swap/token?mint=${mint}`, { cache: "no-store" });
        const j = await r.json();
        if (r.status === 404 || r.status === 400) throw Object.assign(new Error(j.error ?? "Token not found"), { final: true });
        if (!r.ok) throw new Error(j.error ?? "Network busy, retrying");
        setToken(j.token); setLoadErr(null);
        if (j.balances || !j.balancesFailed) setBal(j.balances);
        setBalFailed(!!j.balancesFailed);
        return;
      } catch (e) {
        if ((e as { final?: boolean }).final || i === 3) { setLoadErr((e as Error).message); return; }
        await new Promise((res) => setTimeout(res, 1000 * 2 ** i));
      }
    }
  }, [mint]);
  useEffect(() => { void loadToken(); }, [loadToken, walletAddress]);

  // Soldes seuls (léger) : relus vite si la lecture a échoué, puis toutes les 20 s tant que la boîte est ouverte
  const loadBal = useCallback(async () => {
    try {
      const r = await fetch(`/api/swap/token?mint=${mint}&only=balances`, { cache: "no-store" });
      const j = await r.json();
      if (r.ok && j.balances) { setBal(j.balances); setBalFailed(false); } else setBalFailed(!!j.balancesFailed);
    } catch { setBalFailed(true); }
  }, [mint]);
  useEffect(() => {
    if (!solWallet || !token) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") void loadBal(); }, balFailed ? 3000 : 20_000);
    return () => clearInterval(id);
  }, [solWallet, token, balFailed, loadBal]);

  // Solde SOL lu pour le wallet de l'appli (celui qui signe, aussi pour les wallets créés avec X)
  const [solRaw, setSolRaw] = useState<bigint | null>(null);
  useEffect(() => {
    if (!solWallet || !walletAddress) { setSolRaw(null); return; }
    const get = () => fetch(`/api/solana/balance?wallet=${walletAddress}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (typeof j?.lamports === "number") setSolRaw(BigInt(j.lamports)); }).catch(() => {});
    void get();
    const id = setInterval(() => { if (document.visibilityState === "visible") void get(); }, 20_000);
    return () => clearInterval(id);
  }, [solWallet, walletAddress, bal]);

  const b = BASES[base];
  const inMint = side === "buy" ? b.mint : mint;
  const outMint = side === "buy" ? mint : b.mint;
  const inDec = side === "buy" ? b.decimals : token?.decimals ?? 6;
  const outDec = side === "buy" ? token?.decimals ?? 6 : b.decimals;
  const raw = token ? toRaw(amount, inDec) : null;
  const inBal: bigint | null = side === "buy" && base === "SOL" && solRaw != null ? solRaw : !bal ? null : side === "sell" ? BigInt(bal.token) : base === "SOL" ? BigInt(bal.sol) : base === "USDT" ? BigInt(bal.usdt ?? "0") : base === "WARREN" ? BigInt(bal.warren ?? "0") : BigInt(bal.usdc);
  const spendable = inBal == null ? null : side === "buy" && base === "SOL" ? (inBal > SOL_RESERVE ? inBal - SOL_RESERVE : 0n) : inBal;
  const tooMuch = raw != null && spendable != null && BigInt(raw) > spendable;

  // Prix, 450 ms après la dernière frappe
  useEffect(() => {
    setQuote(null); setQErr(null);
    if (!raw || !token) return;
    const id = ++seq.current;
    setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/swap/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inputMint: inMint, outputMint: outMint, amount: raw, slippageBps: slip, ref: refPost }) });
        const j = await r.json();
        if (id !== seq.current) return;
        if (!r.ok) setQErr(j.error ?? "No price"); else setQuote(j);
      } catch { if (id === seq.current) setQErr(tr("Could not get a price for this swap")); }
      if (id === seq.current) setQuoting(false);
    }, 450);
    return () => clearTimeout(t);
  }, [raw, inMint, outMint, slip, token, tr, refPost]);

  const setPct = (p: number) => {
    if (spendable == null) return;
    const v = (spendable * BigInt(p)) / 100n;
    setAmount(v > 0n ? String(fromRaw(v, inDec)) : "");
  };

  async function swap() {
    if (!raw || !walletType || !token) return;
    setBusy(true);
    try {
      const sig = await executeSwap({ inputMint: inMint, outputMint: outMint, amount: raw, slippageBps: slip, ref: refPost }, walletType);
      toast.success(side === "buy" ? tr(aura ? "Topped up {symbol}" : "Bought {symbol}", { symbol: token.symbol }) : tr(aura ? "Converted {symbol}" : "Sold {symbol}", { symbol: token.symbol }), {
        action: { label: "Solscan", onClick: () => window.open(`https://solscan.io/tx/${sig}`, "_blank", "noopener") },
      });
      setAmount("");
      onSwapped?.(sig);
      setTimeout(() => void loadBal(), 2500);
      setTimeout(() => void loadBal(), 7000);
    } catch (e) {
      const m = (e as Error).message ?? "";
      if (!/reject|cancel|denied|declined/i.test(m)) toast.error(tr(m) || tr("Swap failed"));
    }
    setBusy(false);
  }

  if (loadErr) return <div className="rounded-3xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-border">{tr(loadErr)}</div>;
  if (!token) return <div className="h-[420px] animate-pulse rounded-3xl bg-card ring-1 ring-border" />;

  const outUi = quote ? fromRaw(quote.outAmount, outDec) : 0;
  const minUi = quote ? fromRaw(quote.minOut, outDec) : 0;
  const feeUi = quote && quote.feeBps > 0 ? fromRaw(quote.feeMint === inMint ? quote.inAmount : quote.outAmount, quote.feeMint === inMint ? inDec : outDec) * (quote.feeBps / 10_000) : 0;
  const feeSym = quote?.feeMint === SOL_MINT ? "SOL" : quote?.feeMint === USDC_MINT ? "USDC" : quote?.feeMint === USDT_MINT ? "USDT" : quote?.feeMint === WARREN_BASE_MINT ? "WARREN" : "";
  const inSym = side === "buy" ? base : token.symbol;
  const outSym = side === "buy" ? token.symbol : base;
  const impactHigh = (quote?.priceImpactPct ?? 0) > 5;

  let label = side === "buy" ? tr(aura ? "Top up {symbol}" : "Buy {symbol}", { symbol: token.symbol }) : tr(aura ? "Convert {symbol}" : "Sell {symbol}", { symbol: token.symbol });
  let disabled = busy || quoting || !quote;
  if (!solWallet) { label = isAuthenticated ? tr("Connect a Solana wallet to swap") : tr("Connect wallet"); disabled = isAuthenticated; }
  else if (!raw) { label = tr("Enter an amount"); disabled = true; }
  else if (tooMuch) { label = tr("Insufficient {symbol} balance", { symbol: inSym }); disabled = true; }

  const Logo = ({ src, sym }: { src: string | null; sym: string }) => src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" className="size-6 rounded-full bg-muted object-cover" />
    : <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[11px] font-bold">{sym[0]}</span>;

  return (
    <div className="rounded-3xl bg-card p-4 ring-1 ring-border">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 rounded-2xl bg-muted p-1">
          {(["buy", "sell"] as const).map((s) => (
            <button key={s} onClick={() => { setSide(s); setAmount(""); }}
              className={`flex-1 rounded-xl py-2 text-[15px] font-bold transition-colors ${side === s ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
              {s === "buy" ? tr(aura ? "Top up" : "Buy") : tr(aura ? "Convert" : "Sell")}
            </button>
          ))}
        </div>
        <button onClick={() => setShowSlip((v) => !v)} aria-label={tr("Slippage")}
          className={`flex h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-colors ${showSlip ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
          <Settings2 className="size-4" />{slip / 100}%
        </button>
      </div>

      {showSlip && (
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-muted/50 p-2">
          <span className="px-1 text-xs font-semibold text-muted-foreground">{tr("Slippage")}</span>
          {SLIPS.map((s) => (
            <button key={s} onClick={() => setSlip(s)} className={`rounded-lg px-2.5 py-1 text-xs font-bold ${slip === s ? "bg-foreground text-background" : "text-foreground hover:bg-muted"}`}>{s / 100}%</button>
          ))}
          <input inputMode="decimal" placeholder={tr("Custom")} className="w-20 rounded-lg bg-background px-2 py-1 text-xs outline-none"
            onChange={(e) => { const v = Math.round(parseFloat(e.target.value.replace(",", ".")) * 100); if (v >= 10 && v <= 2000) setSlip(v); }} />
        </div>
      )}

      {/* Je paie */}
      <div className="mt-3 rounded-2xl bg-muted/50 p-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{tr("You pay")}</span>
          {spendable == null && solWallet && <Mirage className="size-4" />}
          {spendable != null && (
            <span className="flex items-center gap-1.5">
              <span className="num">{fmt(fromRaw(inBal ?? 0n, inDec))} {inSym}</span>
              {[50, 100].map((p) => <button key={p} onClick={() => setPct(p)} className="rounded-md bg-background px-1.5 py-0.5 font-bold text-foreground">{p === 100 ? "MAX" : `${p}%`}</button>)}
            </span>
          )}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0"
            className="num min-w-0 flex-1 bg-transparent text-[28px] font-bold text-foreground outline-none placeholder:text-muted-foreground/50" />
          {side === "buy" ? <BasePick base={base} setBase={setBase} skip={mint} /> : <span className="flex items-center gap-1.5 rounded-xl bg-background px-2.5 py-1.5 text-sm font-bold"><Logo src={token.logo} sym={token.symbol} />{token.symbol}</span>}
        </div>
      </div>

      {/* Je reçois */}
      <div className="mt-2 rounded-2xl bg-muted/50 p-3">
        <div className="text-xs text-muted-foreground">{tr("You receive")}</div>
        <div className="mt-2 flex items-center gap-2">
          <span className={`num min-w-0 flex-1 truncate text-[28px] font-bold ${quote ? "text-foreground" : "text-muted-foreground/50"}`}>
            {quoting ? <Mirage className="size-6 text-muted-foreground" /> : quote ? fmt(outUi) : "0"}
          </span>
          {side === "sell" ? <BasePick base={base} setBase={setBase} skip={mint} /> : <span className="flex items-center gap-1.5 rounded-xl bg-background px-2.5 py-1.5 text-sm font-bold"><Logo src={token.logo} sym={token.symbol} />{token.symbol}</span>}
        </div>
      </div>

      {qErr && <p className="mt-2 px-1 text-xs font-semibold text-down">{tr(qErr)}</p>}

      {quote && (
        <div className="mt-3 space-y-1.5 px-1 text-[13px]">
          <Line k={tr("Minimum received")} v={`${fmt(minUi)} ${outSym}`} />
          <Line k={tr("OM fee")} v={quote.feeBps > 0 ? `${quote.feeBps / 100}% · ${fmt(feeUi)} ${feeSym}` : tr("0% (OM token)")} />
          {quote.feeBps >= 30 && <Line k="OMERO" v={tr("+1 per $1 swapped")} />}
          {!!quote.refBps && quote.ref && <Line k={tr("Holder share")} v={tr("40% of the fee to {who}", { who: `${quote.ref.slice(0, 4)}…${quote.ref.slice(-4)}` })} />}
          {quote.priceImpactPct != null && <Line k={tr("Price impact")} v={`${quote.priceImpactPct < 0.01 ? "<0.01" : quote.priceImpactPct.toFixed(2)}%`} warn={impactHigh} />}
          {quote.route.length > 0 && <Line k={tr("Route")} v={quote.route.join(" › ")} />}
        </div>
      )}

      {/* Un seul clic pour acheter ou vendre */}
      <button onClick={solWallet ? swap : () => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} disabled={disabled}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-foreground text-[16px] font-bold text-background transition-opacity active:opacity-80 disabled:opacity-40">
        {busy && <Mirage className="size-4" />}{label}
      </button>
      {/* Terminal : le risque du trading reste visible sans rien ouvrir */}
      {aura && path.startsWith("/terminal") && <p className="mt-3 px-1 text-[13px] leading-snug text-muted-foreground">{tr("Trading $AURA is at the trader's own risk. Sefaco is here for the games, not for trading.")}</p>}
      {aura && <AuraInfo tokenPage={token.om_id ? `/launchpad/${token.om_id}` : null} />}
      {!aura && token.om_id && (
        <a href={`/launchpad/${token.om_id}`} className="mt-2 flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground">{tr("OM token page")}<ExternalLink className="size-3" /></a>
      )}
    </div>
  );
}

const BASE_NAME: Record<Base, string> = { SOL: "Solana", USDC: "USD Coin", USDT: "Tether USD", WARREN: "Warren Currency" };

/** Choix de la crypto de paiement : un bouton, puis une petite fenêtre avec la liste (fermée par la croix ou en touchant ailleurs) */
function BasePick({ base, setBase, skip }: { base: Base; setBase: (b: Base) => void; skip?: string }) {
  const { tr } = useT();
  const [pos, setPos] = useState<{ x: number; top: number; up: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pos) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setPos(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPos(null); };
    const t = setTimeout(() => document.addEventListener("pointerdown", off), 0);
    document.addEventListener("keydown", esc);
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [pos]);
  const w = 240;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={!!pos}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const up = r.bottom + 220 > window.innerHeight; setPos({ x: Math.max(12, Math.min(window.innerWidth - w - 12, r.right - w)), top: up ? r.top - 8 : r.bottom + 8, up }); }}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-background py-1.5 pl-1.5 pr-2.5 text-[15px] font-bold text-foreground">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BASES[base].logo} alt="" className="size-6 rounded-full" />{base}<ChevronDown className="size-4 text-muted-foreground" />
      </button>
      {pos && createPortal(
        <div ref={box} role="dialog" aria-label={tr("Choose a crypto")} style={{ left: pos.x, width: w, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          className="fixed z-[140] rounded-2xl border border-border bg-background p-1.5 shadow-xl">
          <div className="flex items-center justify-between px-2 pb-1 pt-0.5">
            <p className="text-[12px] font-semibold text-muted-foreground">{tr("Choose a crypto")}</p>
            <button type="button" onClick={() => setPos(null)} aria-label={tr("Close")} className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
          </div>
          {(Object.keys(BASES) as Base[]).filter((k) => BASES[k].mint !== skip).map((k) => (
            <button key={k} type="button" onClick={() => { setBase(k); setPos(null); }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left ${base === k ? "bg-muted" : "hover:bg-muted/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={BASES[k].logo} alt="" className="size-8 rounded-full" />
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-bold text-foreground">{k}</span><span className="block text-[12px] text-muted-foreground">{BASE_NAME[k]}</span></span>
              {base === k && <Check className="size-4 text-foreground" />}
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}

function Line({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{k}</span>
      <span className={`num truncate text-right font-semibold ${warn ? "text-down" : "text-foreground"}`}>{v}</span>
    </div>
  );
}
