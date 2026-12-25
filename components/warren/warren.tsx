"use client";

/**
 * $WARREN sur OM : logo (fixe ou pièce qui tourne), fenêtre de pourboire, carte sur le profil,
 * et l'animation de pièces quand on reçoit des $WARREN.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { Aurora, HoloEmblem } from "@/components/shared/card-fx";
import { PendingTipError, sendSplToken } from "@/lib/solana/send-spl";
import { AURA_COIN, AURA_MINT, AURA_TIP_AMOUNTS } from "@/lib/aura";
import { WARREN_MINT, WARREN_SUPPLY, WARREN_TIP_AMOUNTS } from "@/lib/warren";

const isSol = (w: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);
/** Quantité précise, pour les petits montants (0.1 $WARREN de cashback s'affiche) */
const fmtWx = (n: number) => (n >= 10_000 ? fmtW(n) : n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 4 }));
const fmtW = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K` : Math.floor(n).toLocaleString("en-US");
const fmtUsd = (n: number) => `$${n >= 1 || n === 0 ? n.toFixed(2) : n.toFixed(4)}`;

/** Logo $WARREN (fixe) */
export function WarrenLogo({ size = 20, className = "" }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/warren.png" alt="WARREN" width={size} height={size} className={`shrink-0 object-contain ${className}`} style={{ width: size, height: size }} />;
}

/** Pièce $AURA (token partenaire) */
export function AuraLogo({ size = 20, className = "" }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={AURA_COIN} alt="AURA" width={size} height={size} className={`shrink-0 object-contain ${className}`} style={{ width: size, height: size }} />;
}

type Holding = { amount: number; usd: number | null; price: number | null; received: number; sent: number; known?: boolean; cashback?: { pendingUsd: number; pendingVolume: number; paidWarren: number } };
function useWarrenHolding(wallet: string | null, aura = false) {
  const [h, setH] = useState<Holding | null>(null);
  const load = useCallback(() => {
    if (!wallet || !isSol(wallet)) return;
    fetch(`/api/warren/holding?wallet=${wallet}${aura ? "&token=aura" : ""}`, { cache: "no-store" }).then((r) => r.json()).then(setH).catch(() => {});
  }, [wallet, aura]);
  useEffect(() => { load(); }, [load]);
  return { h, reload: load };
}

/** Fenêtre de pourboire en $WARREN ou $AURA (envoi direct de wallet à wallet, OM ne prend rien). */
export function WarrenTipSheet({ to, name, postId, replyId, initial, onClose, onSent }: { to: string; name: string; postId?: string; replyId?: string; initial?: number; onClose: () => void; onSent?: (amount: number) => void }) {
  const { tr } = useT();
  const { walletAddress, walletType } = useAuth();
  const [token, setToken] = useState<"WARREN" | "AURA">("WARREN");
  const aura = token === "AURA", mint = aura ? AURA_MINT : WARREN_MINT;
  const amounts = aura ? AURA_TIP_AMOUNTS : WARREN_TIP_AMOUNTS, Logo = aura ? AuraLogo : WarrenLogo;
  const { h: mineW } = useWarrenHolding(walletAddress);
  const { h: mineA } = useWarrenHolding(aura ? walletAddress : null, true);
  const mine = aura ? mineA : mineW;
  const [amount, setAmount] = useState<number>(initial ?? WARREN_TIP_AMOUNTS[0]);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const value = custom ? Number(custom.replace(",", ".")) : amount;
  const bal = mine?.amount ?? null;
  // Prix du $WARREN (lu avec le solde ; sinon via la fiche du destinataire)
  const { h: them } = useWarrenHolding(aura || mine?.price ? null : to);
  const price = mine?.price ?? (aura ? null : them?.price) ?? null;
  // $AURA sans prix connu (peu de liquidité) : on ne montre pas de valeur plutôt qu'une fausse
  const noPrice = aura && mine != null && price == null;
  const pick = (t: "WARREN" | "AURA") => { if (busy || t === token) return; setToken(t); setCustom(""); setAmount(t === "AURA" ? AURA_TIP_AMOUNTS[0] : initial ?? WARREN_TIP_AMOUNTS[0]); };
  const usdVal = price && value > 0 ? value * price : null;
  const tooMuch = bal != null && value > bal;
  const ok = !!mint && value > 0 && !tooMuch && !busy;

  const inFlight = useRef(false);
  // Enregistre le pourboire (relu on-chain côté serveur) ; le serveur répond 202 tant que la transaction n'est pas visible
  async function record(sig: string): Promise<boolean> {
    for (let i = 0; i < 8; i++) {
      const r = await fetch("/api/warren/tip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sig, to, amount: value, postId, replyId, token }) }).catch(() => null);
      if (r && r.status !== 202) return r.ok;
      await new Promise((res) => setTimeout(res, 2500));
    }
    return false;
  }

  async function send() {
    if (!ok || !mint || inFlight.current) return;
    if (!walletAddress || !walletType) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    if (!isSol(walletAddress)) { toast.error(tr(aura ? "Connect a Solana wallet to send $AURA" : "Connect a Solana wallet to send $WARREN")); return; }
    if (walletAddress === to) { toast.error(tr("You can't tip yourself")); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      let sig: string;
      try {
        sig = await sendSplToken({ walletType, from: walletAddress, to, mint, amount: custom || String(amount) });
      } catch (e) {
        // Envoyée mais confirmation lente : on tente quand même l'enregistrement
        if (e instanceof PendingTipError) sig = e.sig; else throw e;
      }
      const saved = await record(sig);
      if (!saved) toast.message(tr("Sent on-chain, it will show up on OM in a moment"));
      setDone(true);
      // Le compteur du post est en $WARREN : un tip $AURA ne s'y ajoute pas
      onSent?.(aura ? 0 : value);
      window.dispatchEvent(new CustomEvent("warren-sent"));
      setTimeout(onClose, 2600);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      console.error("[warren-tip]", e);
      toast.error(/reject|cancel|denied/i.test(m) ? tr("Cancelled")
        : /insufficient|0x1\b|lamports/i.test(m) ? tr("Not enough SOL for network fees")
        : /wallet not found|reconnect/i.test(m) ? tr("Reconnect your wallet, then try again")
        : /invalid amount/i.test(m) ? tr("Invalid amount")
        : /invalid recipient/i.test(m) ? tr("This address can't receive tips")
        : tr("Tip failed, try again"));
    } finally { setBusy(false); inFlight.current = false; }
  }

  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-[2px]" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-t-[28px] border-t border-border bg-card px-5 pb-8 pt-2 text-foreground shadow-2xl">
        <button onClick={() => { if (!busy) onClose(); }} aria-label={tr("Close")} className="mx-auto mb-3 flex h-6 w-full items-center justify-center">
          <span className="h-1.5 w-11 rounded-full bg-muted-foreground/30" />
        </button>
        {done ? (
          <div className="flex flex-col items-center py-6 text-center">
            <Logo size={120} className="warren-pop" />
            <p className="mt-4 text-xl font-extrabold">{fmtW(value)} ${token}</p>
            {usdVal != null && <p className="num mt-0.5 text-[15px] font-semibold text-muted-foreground">≈ {fmtUsd(usdVal)}</p>}
            <p className="mt-1 text-sm text-muted-foreground">{tr("sent to {name}", { name })}</p>
          </div>
        ) : (
          <>
            <div className="mb-5 flex items-center gap-3">
              <Logo size={52} />
              <div className="min-w-0">
                <p className="text-lg font-bold">{tr(aura ? "Tip in $AURA" : "Tip in $WARREN")}</p>
                <p className="truncate text-[13px] text-muted-foreground">{tr("to {name}, straight to their wallet", { name })}</p>
              </div>
            </div>
            {/* Choix du token ($AURA bloqué si lib/aura.ts n'a pas d'adresse) */}
            <div className="mb-4 grid grid-cols-2 gap-2">
              {(["WARREN", "AURA"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={token === k} disabled={busy || (k === "AURA" && !AURA_MINT)} onClick={() => pick(k)}
                  className={`flex h-12 items-center gap-2 rounded-2xl px-3 text-[14px] font-bold ${token === k ? "border-2 border-foreground" : "border border-border text-muted-foreground hover:bg-muted"}`}>
                  {k === "AURA" ? <AuraLogo size={24} /> : <WarrenLogo size={24} />}${k}
                  {k === "AURA" && !AURA_MINT && <span className="ml-auto truncate rounded-full bg-muted px-2 py-0.5 text-[11px]">{tr("Soon")}</span>}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {amounts.map((a) => (
                <button key={a} onClick={() => { setAmount(a); setCustom(""); }}
                  className={`num h-12 rounded-2xl text-[15px] font-bold transition-colors ${!custom && amount === a ? "bg-foreground text-background" : "border border-border text-foreground hover:bg-muted"}`}>
                  {a >= 1000 ? `${a / 1000}K` : a}
                </button>
              ))}
            </div>
            <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9.,]/g, ""))} inputMode="decimal" placeholder={tr("Other amount")}
              className="num mt-2 h-12 w-full rounded-2xl border border-border bg-transparent px-4 text-[15px] font-semibold outline-none focus:border-foreground" />
            {!noPrice && <div className="mt-3 flex items-center justify-between rounded-2xl bg-muted/60 px-4 py-3">
              <span className="text-[13px] font-semibold text-muted-foreground">{tr("Value")}</span>
              <span className="num text-[20px] font-extrabold text-foreground">{usdVal != null ? `≈ ${fmtUsd(usdVal)}` : price ? "$0.00" : "…"}</span>
            </div>}
            <div className="mt-3 flex items-center justify-between text-[13px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><Logo size={16} />{tr("Your balance")}</span>
              <span className={`num font-semibold ${tooMuch ? "text-down" : "text-foreground"}`}>{bal == null ? "…" : fmtW(bal)}</span>
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">{tr("0% fee. OM takes nothing, everything goes to {name}.", { name })}</p>
            <button onClick={send} disabled={!ok} className="mt-5 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
              {busy ? <Mirage className="size-5" /> : tooMuch ? tr(aura ? "Not enough $AURA" : "Not enough $WARREN") : tr(aura ? "Send {n} $AURA" : "Send {n} $WARREN", { n: fmtW(value || 0) })}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Bouton « pièce Warren » : ouvre la fenêtre de pourboire. */
export function WarrenTipButton({ to, name, postId, replyId, size = 21, variant = "icon", className = "", total, tippedByMe = false }: { to: string; name: string; postId?: string; replyId?: string; size?: number; variant?: "icon" | "pill"; className?: string; total?: number; tippedByMe?: boolean }) {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const [open, setOpen] = useState(false);
  const [tipped, setTipped] = useState(tippedByMe);
  // Quantité de $WARREN reçue sur le post (s'ajoute tout de suite après mon tip)
  const [sum, setSum] = useState(total ?? 0);
  useEffect(() => { setSum(total ?? 0); }, [total]);
  const box = useRef<HTMLSpanElement>(null);
  const own = !!walletAddress && walletAddress === to;
  if (!isSol(to)) return null;
  // Sur son propre post : seulement le total reçu (pas de bouton), et rien si personne n'a encore tippé
  if (own) {
    if (variant === "pill" || !(sum > 0)) return null;
    return (
      <span className={`flex shrink-0 items-center gap-1 ${className}`} aria-label={tr("$WARREN received")}>
        <span className="block overflow-hidden rounded-full"><WarrenLogo size={size} /></span>
        <span className="num text-[13px] font-semibold text-muted-foreground">{fmtW(sum)}</span>
      </span>
    );
  }
  const go = (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setOpen(true);
  };
  // Comme le like : la pièce s'écrase puis rebondit, un anneau doré s'ouvre et des éclats partent en cercle
  const celebrate = (amount?: number) => {
    setTipped(true);
    if (amount && amount > 0) setSum((n) => n + amount);
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.querySelector<HTMLElement>("[data-coin]")?.animate([{ scale: "1" }, { scale: ".7" }, { scale: "1.3", rotate: "-12deg" }, { scale: ".95", rotate: "6deg" }, { scale: "1", rotate: "0deg" }], { duration: 560, easing: "ease-out" });
    el.querySelector<HTMLElement>("[data-ring]")?.animate([{ scale: ".4", opacity: .9 }, { scale: "1.7", opacity: 0 }], { duration: 560, easing: "cubic-bezier(.2,.7,.3,1)" });
    el.querySelectorAll<HTMLElement>("[data-spark]").forEach((sp, k, all) => {
      const a = (k / all.length) * Math.PI * 2 + 0.2, d = (k % 2 ? 0.8 : 1.05) * 22;
      sp.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }], { duration: 600, delay: 60, easing: "cubic-bezier(.15,.75,.3,1)" });
    });
  };
  const sheet = open && <WarrenTipSheet to={to} name={name} postId={postId} replyId={replyId} onSent={celebrate} onClose={() => setOpen(false)} />;
  if (variant === "pill") return (
    <>
      <button onClick={go} className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted ${className}`}>
        <span ref={box} className="relative inline-grid place-items-center"><span data-coin className="block"><WarrenLogo size={18} /></span><TipBurstParts /></span>{tr("Tip")}
      </button>
      {sheet}
    </>
  );
  return (
    <>
      <button onClick={go} aria-label={tr("Tip in $WARREN")} className={`wtip relative flex shrink-0 items-center ${className}`}>
        <span ref={box} className="relative inline-grid place-items-center">
          <span data-coin className={`wtip-coin relative block overflow-hidden rounded-full ${tipped ? "ring-2 ring-[#f5c84c]" : ""}`}><WarrenLogo size={size} /><span className="wtip-glint" /></span>
          <TipBurstParts />
        </span>
        {sum > 0 && <span className={`num ml-1 text-[13px] font-semibold ${tipped ? "text-[#d4a72c]" : "text-muted-foreground"}`}>{fmtW(sum)}</span>}
      </button>
      {sheet}
    </>
  );
}

/** Anneau et éclats dorés de l'animation de tip (cachés au repos). */
function TipBurstParts() {
  return (
    <>
      <span data-ring aria-hidden className="pointer-events-none absolute -inset-1 rounded-full border-2 border-[#f5c84c] opacity-0" />
      {Array.from({ length: 8 }, (_, k) => (
        <i key={k} data-spark aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 rounded-full opacity-0" style={{ width: k % 2 ? 4 : 6, height: k % 2 ? 4 : 6, margin: k % 2 ? -2 : -3, background: k % 2 ? "#ffe9a8" : "#f5c84c" }} />
      ))}
    </>
  );
}

/** Carte Warren du profil, façon carte bancaire du wallet : part détenue sur les 21 000 000. */
export function WarrenCard({ wallet, reveal = false }: { wallet: string; reveal?: boolean }) {
  const { tr } = useT();
  const { h, reload } = useWarrenHolding(wallet);
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    const f = () => setTimeout(reload, 4000);
    window.addEventListener("warren-sent", f);
    return () => window.removeEventListener("warren-sent", f);
  }, [reload]);
  if (!isSol(wallet) || !h) return null;
  const pct = (h.amount / WARREN_SUPPLY) * 100;
  const live = reveal && h.amount > 0; // pas de $WARREN : carte immobile, sans éclat
  const flip = () => setFlipped((v) => !v);
  return (
    <div className={reveal ? "wcard-stage" : "mt-3"}>
    {/* Entrée à plat (plus de bascule 3D qui dérapait) ; la vie vient du métal et du reflet holo */}
    <div className={reveal ? "wcard-rise" : ""}>
    {/* Toucher la carte la retourne : les détails sont au dos */}
    <div role="button" tabIndex={0} aria-label={tr("Flip the card")} onClick={flip} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && flip()} className={`wcard-flip cursor-pointer ${flipped ? "is-flipped" : ""}`}>
    <div className={`wcard-face wc-card wc-warren wc-static !relative ${live ? "wcard-lit" : ""} ${reveal && !live ? "wcard-empty" : ""}`}>
      <Aurora colors={["rgba(255,250,225,.55)", "rgba(255,236,170,.4)", "rgba(255,255,255,.35)"]} />
      <HoloEmblem src="/warren.png" style={{ right: -8, top: 46, width: 142, height: 142 }} />
      <svg className="wc-deco" width="42" height="32" viewBox="0 0 42 32" style={{ left: 18, top: 96 }} aria-hidden>
        <defs><linearGradient id="wr-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbeec0" /><stop offset=".5" stopColor="#d9b85c" /><stop offset="1" stopColor="#f5e3a3" /></linearGradient></defs>
        <rect x="1" y="1" width="40" height="30" rx="6" fill="url(#wr-chip)" stroke="rgba(60,40,0,.35)" />
        <path d="M1 11h12M1 21h12M29 11h12M29 21h12M13 1v30M29 1v30M13 16h16" stroke="rgba(80,55,10,.45)" fill="none" />
      </svg>
      <div className="flex h-[30px] items-center justify-between">
        <span className="flex items-center gap-2 text-[16px] font-bold"><WarrenLogo size={26} />Warren</span>
        <span className="num text-[16px] font-bold">{h.usd != null ? fmtUsd(h.usd) : ""}</span>
      </div>
      <p className="num ml-[58px] mt-[30px] whitespace-nowrap text-[30px] font-extrabold leading-none tracking-tight">
        {Math.floor(h.amount).toLocaleString("en-US")}<span className="text-[15px] font-bold opacity-75">/{WARREN_SUPPLY.toLocaleString("en-US")}</span>
      </p>
      <div className="mt-auto flex items-end justify-between">
        <p className="wc-emb font-mono text-[15px] font-semibold">•••• •••• {wallet.slice(-4)}</p>
        <div className="text-right text-[11px] font-semibold leading-tight">
          <p>{pct >= 0.01 ? pct.toFixed(2) : pct > 0 ? "<0.01" : "0"}% {tr("of supply")}</p>
          <p className="opacity-80">{tr("Tips received")} <span className="num font-bold">{fmtW(h.received)}</span></p>
          {/* Cashback toujours affiché, même 0.1 $WARREN */}
          <p className="opacity-80">{tr("Cashback")} <span className="num font-bold">{fmtWx(h.cashback?.paidWarren ?? 0)}</span>{(h.cashback?.pendingUsd ?? 0) > 0 && <span className="num"> · +${h.cashback!.pendingUsd.toFixed(2)}</span>}</p>
        </div>
      </div>
    </div>
    {/* Dos de la carte : tous les détails */}
    <div className="wcard-face wcard-back wc-card wc-warren wc-static">
      <Aurora colors={["rgba(255,250,225,.5)", "rgba(255,236,170,.35)", "rgba(255,255,255,.3)"]} />
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[15px] font-bold"><WarrenLogo size={22} />{tr("Card details")}</span>
        <span className="font-mono text-[12px] font-semibold opacity-80">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>
      </div>
      <dl className="num mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px] leading-tight">
        {([
          [tr("Balance"), `${h.amount.toLocaleString("en-US", { maximumFractionDigits: h.amount >= 1 ? 2 : 6 })} $WARREN`],
          [tr("Value"), h.usd != null ? fmtUsd(h.usd) : "-"],
          [tr("Price"), h.price != null ? `$${h.price < 0.01 ? h.price.toPrecision(3) : h.price.toFixed(4)}` : "-"],
          [tr("Share of supply"), `${pct >= 0.0001 ? pct.toFixed(4) : pct > 0 ? "<0.0001" : "0"}%`],
          [tr("Tips received"), fmtWx(h.received)],
          [tr("Tips sent"), fmtWx(h.sent)],
          [tr("Cashback received"), `${fmtWx(h.cashback?.paidWarren ?? 0)} $WARREN`],
          [tr("Cashback pending"), (h.cashback?.pendingUsd ?? 0) > 0 ? `$${h.cashback!.pendingUsd.toFixed(2)}` : "-"],
        ] as [string, string][]).map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="truncate font-semibold opacity-70">{k}</dt><dd className="truncate font-extrabold">{v}</dd></div>
        ))}
      </dl>
      <p className="mt-auto text-center text-[10.5px] font-semibold opacity-70">{tr("Total supply")} {WARREN_SUPPLY.toLocaleString("en-US")} · {tr("Tap to flip back")}</p>
    </div>
    </div>
    </div>
    </div>
  );
}

/** Petit bouton « Warren » (logo et quantité) sur le profil : la carte Warren s'ouvre dans une fenêtre. */
export function WarrenCardButton({ wallet, size = "sm" }: { wallet: string; size?: "sm" | "lg" }) {
  const { tr } = useT();
  const { h } = useWarrenHolding(wallet);
  const [open, setOpen] = useState(false);
  // Toujours affiché sur un wallet Solana, même à 0 ; le chiffre arrive quand le solde est lu
  if (!isSol(wallet)) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="$WARREN" className={size === "lg"
        ? "inline-flex h-11 items-center gap-2 rounded-full border border-border pl-1.5 pr-4 text-[14px] font-bold text-foreground transition-colors hover:bg-muted"
        : "inline-flex items-center gap-1.5 rounded-full bg-muted py-1 pl-1 pr-3 text-[13px] font-bold text-foreground"}>
        <WarrenLogo size={size === "lg" ? 30 : 22} /><span className="num">{h ? fmtW(h.amount) : "0"}</span>
      </button>
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label={tr("Warren card")} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          className="wcard-modal fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/70 px-6 backdrop-blur-sm">
          <div className="w-full max-w-[380px]" onClick={(e) => e.stopPropagation()}>
            <WarrenCard wallet={wallet} reveal />
            {h && h.amount > 0 ? (
              <p className="wcard-cap mt-7 text-center text-[15px] font-semibold text-white/85">{tr("Only 21,000,000 $WARREN will ever exist.")}</p>
            ) : (
              <div className="mt-7 text-center">
                <p className="text-[15px] font-semibold text-white/85">{tr("No $WARREN yet. Only 21,000,000 will ever exist.")}</p>
                <Link href={`/terminal?mint=${WARREN_MINT}`} onClick={() => setOpen(false)} className="mt-4 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-bold text-black"><WarrenLogo size={22} />{tr("Get $WARREN")}</Link>
              </div>
            )}
          </div>
          <button onClick={() => setOpen(false)} aria-label={tr("Close")} className="absolute right-5 top-[max(20px,env(safe-area-inset-top))] flex size-10 items-center justify-center rounded-full bg-white/15 text-white"><X className="size-5" /></button>
        </div>,
        document.body,
      )}
    </>
  );
}

/** Bandeau quand on reçoit des $WARREN (vérifié toutes les 20 s pour la personne connectée). */
export function WarrenWatcher() {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const [show, setShow] = useState<{ amount: number; from: string; aura: boolean } | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !walletAddress || !isSol(walletAddress)) return;
    const key = `warren-seen:${walletAddress}`;
    let after = ""; try { after = localStorage.getItem(key) ?? ""; } catch { /* rien */ }
    if (!after) { after = new Date().toISOString(); try { localStorage.setItem(key, after); } catch { /* rien */ } }
    let off = false;
    const tick = async () => {
      if (document.hidden) return;
      const j = await fetch(`/api/warren/incoming?after=${encodeURIComponent(after)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      if (off || !j) return;
      const all = (j.tips ?? []) as { amount: number; from: string; token?: string }[];
      // Un seul token par bandeau (on n'additionne pas $WARREN et $AURA) : le dernier reçu
      const tips = all.filter((t) => t.token === all[all.length - 1].token);
      if (tips.length) {
        after = j.now; try { localStorage.setItem(key, after); } catch { /* rien */ }
        const total = tips.reduce((n, t) => n + t.amount, 0);
        setShow({ amount: total, from: tips.length === 1 ? tips[0].from : tr("{n} people", { n: tips.length }), aura: tips[0].token === "AURA" });
      }
    };
    tick();
    const id = setInterval(tick, 20_000);
    return () => { off = true; clearInterval(id); };
  }, [isAuthenticated, walletAddress, tr]);

  useEffect(() => { if (!show) return; const t = setTimeout(() => setShow(null), 5200); return () => clearTimeout(t); }, [show]);
  if (!show) return null;
  return createPortal(
    <div onClick={() => setShow(null)} className="fixed inset-x-0 top-0 z-[120] flex justify-center px-4 pt-[max(12px,env(safe-area-inset-top))]">
      <div className="warren-in flex w-full max-w-sm items-center gap-3 rounded-[22px] border border-border bg-card px-4 py-3 text-foreground shadow-2xl">
        {show.aura ? <AuraLogo size={44} className="warren-pop" /> : <WarrenLogo size={44} className="warren-pop" />}
        <div className="min-w-0 flex-1">
          <p className="num text-[17px] font-extrabold">+{Math.floor(show.amount).toLocaleString("en-US")} {show.aura ? "$AURA" : "$WARREN"}</p>
          <p className="truncate text-[13px] text-muted-foreground">{tr("from {name}", { name: show.from })}</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
