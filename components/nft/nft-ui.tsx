"use client";
/* eslint-disable @next/next/no-img-element */
/** Morceaux d'interface du marché NFT : carte d'un NFT (cadre avec like), feuille du bas, choix de la monnaie, prix. */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X } from "lucide-react";
import { BurstHeart, RollingNumber } from "@/components/motion/moments";
import { SolanaMark } from "@/components/shared/solana-mark";

/** SOL, USDC, ou l'adresse du token de la collection */
export type Cur = string;

export const fmtPrice = (p: number | string, cur: string) => {
  const n = Number(p);
  const s = n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n >= 1 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return `${s} ${cur}`;
};

export function CurIcon({ cur, className = "size-4" }: { cur: string; className?: string }) {
  if (cur === "USDC") return <img src="/usdc-coin.png" alt="USDC" className={`${className} rounded-full`} />;
  if (cur === "SOL") return <SolanaMark className={className} />;
  if (cur === "OMUSD") return <img src="/omusd.png" alt="OMUSD" className={`${className} rounded-full`} />;
  // Token choisi par la collection : pastille avec sa première lettre
  return <span className={`${className} inline-flex shrink-0 items-center justify-center rounded-full bg-foreground text-[60%] font-bold text-background`} aria-hidden>{cur.slice(0, 1)}</span>;
}

/** Like d'un NFT : met à jour tout de suite, puis suit la réponse du serveur. */
export function useLike(mint: string, liked0: boolean, likes0: number) {
  const [st, setSt] = useState({ liked: liked0, likes: likes0 });
  useEffect(() => { setSt({ liked: liked0, likes: likes0 }); }, [mint, liked0, likes0]);
  async function toggle() {
    setSt((s) => ({ liked: !s.liked, likes: s.likes + (s.liked ? -1 : 1) }));
    const r = await fetch("/api/nft/like", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mint }) }).catch(() => null);
    if (r?.status === 401) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); setSt({ liked: liked0, likes: likes0 }); return; }
    const j = await r?.json().catch(() => null);
    if (j && typeof j.likes === "number") setSt({ liked: !!j.liked, likes: j.likes });
  }
  return { ...st, toggle };
}

export function LikeButton({ mint, liked, likes, className = "" }: { mint: string; liked: boolean; likes: number; className?: string }) {
  const l = useLike(mint, liked, likes);
  return (
    <button
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); void l.toggle(); }}
      aria-label="Like"
      className={`flex h-9 items-center gap-1.5 rounded-full bg-black/65 pl-2.5 pr-3 text-[12px] font-bold text-white backdrop-blur-md ${className}`}
    >
      <BurstHeart liked={l.liked} size={16} color="#f43f5e" strokeWidth={2.2} />
      <RollingNumber value={l.likes} className="num" />
    </button>
  );
}

/**
 * Carte d'un NFT, comme la référence : grand cadre arrondi, image aux coins arrondis posée sur un bandeau sombre
 * (dernière vente, mise en vente…), puis le nom et ses pastilles à gauche, le prix et « Buy now » à droite.
 */
export function NftCard({ href, mint, image, name, collection, price, sub, likes = 0, liked = false, action, standard }: {
  href: string; mint: string; image: string | null; name: string; collection?: string | null; price?: string | null; sub?: string | null;
  likes?: number; liked?: boolean; action?: React.ReactNode; standard?: string | null;
}) {
  const num = name.match(/#\s?\d[\d,]*/)?.[0]?.replace(/\s/, "") ?? null;
  const title = (collection || (num ? name.replace(/#\s?\d[\d,]*/, "").trim() : name) || name).trim();
  const [amount, cur] = price ? [price.split(" ")[0], price.split(" ")[1] ?? ""] : [null, ""];
  const l = useLike(mint, liked, likes);
  const pill = "flex h-7 shrink-0 items-center gap-1 rounded-[10px] bg-gradient-to-br from-zinc-900 to-zinc-700 px-3 text-[11px] font-bold text-white";
  return (
    <div className="@container flex min-w-0 flex-col rounded-[34px] border border-border bg-card p-2 shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
      <Link href={href} className="block overflow-hidden rounded-[28px] bg-zinc-900">
        {/* Image entière dans le cadre : jamais coupée ; si elle n'est pas carrée, une copie floue remplit les bords */}
        <div className="relative aspect-square overflow-hidden rounded-[28px] bg-muted">
          {image && <img src={image} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-xl" />}
          {image && <img src={image} alt="" loading="lazy" className="relative size-full object-contain" />}
        </div>
        <p className="truncate px-4 py-2 text-center text-[12px] font-semibold text-zinc-300">{sub || collection || "Solana NFT"}</p>
      </Link>
      <div className="flex items-stretch gap-2.5 px-2.5 pb-2 pt-3 @[320px]:gap-3 @[320px]:px-3">
        <div className="min-w-0 flex-1">
          <Link href={href} className="block truncate text-[16px] font-semibold leading-tight tracking-tight @[320px]:text-[19px]">
            {title} {num && <span className="num text-muted-foreground">{num}</span>}
          </Link>
          <div className="scrollbar-none mt-2.5 flex gap-1.5 overflow-x-auto">
            <button onClick={() => void l.toggle()} aria-label="Like" className={pill}>
              <BurstHeart liked={l.liked} size={14} color="#f43f5e" strokeWidth={2.4} /><RollingNumber value={l.likes} className="num" />
            </button>
            {cur && <span className={pill}>{cur}</span>}
            {standard && <span className={pill}>{standard === "core" ? "Core" : "NFT"}</span>}
          </div>
        </div>
        {(amount || action) && <span className="w-px shrink-0 bg-border" />}
        {action ? <div className="flex w-[42%] shrink-0 items-center">{action}</div> : amount ? (
          <div className="flex shrink-0 flex-col items-end justify-between">
            <p className="num text-[19px] font-bold leading-none tracking-tight @[320px]:text-[24px]">{amount}<span className="ml-1 text-[12px] font-semibold text-muted-foreground">{cur}</span></p>
            <Link href={href} className="mt-2 flex items-center gap-1 text-[13px] font-bold">Buy now<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M7 17L17 7M9 7h8v8" /></svg></Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Feuille qui monte du bas de l'écran. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col justify-end sm:items-center sm:justify-center">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] bg-background p-5 pb-8 sm:max-w-md sm:rounded-[28px]">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-[18px] font-bold">{title}</p>
          <button onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-full bg-muted"><X className="size-4" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Saisie d'un prix avec le choix SOL ou USDC. */
export function PriceInput({ value, onChange, cur, onCur, token }: { value: string; onChange: (v: string) => void; cur: Cur; onCur: (c: Cur) => void; /** token de paiement de la collection, en plus de SOL et USDC */ token?: { mint: string; symbol: string } | null }) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-2 pl-4">
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))}
        placeholder="0.00"
        className="num min-w-0 flex-1 bg-transparent text-[24px] font-bold outline-none"
      />
      <div className="flex shrink-0 gap-1 rounded-full bg-muted p-1">
        {/* OMUSD : grisé tant que le stablecoin d'OM n'est pas lancé */}
        {[{ v: "SOL", l: "SOL" }, { v: "USDC", l: "USDC" }, { v: "OMUSD", l: "OMUSD", off: !process.env.NEXT_PUBLIC_OMUSD_MINT }, ...(token ? [{ v: token.mint, l: token.symbol }] : [])].map((c) => (
          <button key={c.v} onClick={() => onCur(c.v)} disabled={"off" in c && c.off} title={"off" in c && c.off ? "Soon" : undefined} className={`flex h-8 max-w-[110px] items-center gap-1.5 rounded-full px-3 text-[12px] font-bold disabled:opacity-40 ${cur === c.v ? "bg-foreground text-background" : "text-muted-foreground"}`}>
            <CurIcon cur={c.l} className="size-3.5" /><span className="truncate">{c.l}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Glisser pour acheter : le rond blanc se tire jusqu'au bout, puis l'achat s'ouvre. */
export function SlideToBuy({ label, onDone, disabled = false, tapToo = true, className = "" }: { label: string; onDone: () => void; disabled?: boolean; /** faux : un simple toucher ne valide pas (seulement le glissement, ou le clavier) */ tapToo?: boolean; className?: string }) {
  const [x, setX] = useState(0);
  const [drag, setDrag] = useState<{ start: number; max: number } | null>(null);
  const moved = useRef(false);
  const KNOB = 56;
  function down(e: React.PointerEvent<HTMLButtonElement>) {
    if (disabled) return;
    const track = e.currentTarget.parentElement!.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    moved.current = false;
    setDrag({ start: e.clientX - x, max: track.width - KNOB - 8 });
  }
  function move(e: React.PointerEvent) {
    if (!drag) return;
    const nx = Math.max(0, Math.min(drag.max, e.clientX - drag.start));
    if (nx > 4) moved.current = true;
    setX(nx);
  }
  function up() {
    if (!drag) return;
    const done = x >= drag.max * 0.85;
    setDrag(null);
    setX(0);
    if (done) onDone();
  }
  return (
    <div className={`relative h-[68px] flex-1 select-none overflow-hidden rounded-full bg-foreground ${disabled ? "opacity-40" : ""} ${className}`}>
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center pl-12 text-[15px] font-bold text-background" style={{ opacity: 1 - x / 220 }}>{label}</span>
      <button
        type="button" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={(e) => { if (!moved.current && !disabled && (tapToo || e.detail === 0)) onDone(); moved.current = false; }}
        className="absolute left-1.5 top-1.5 flex size-14 touch-none items-center justify-center rounded-full bg-background text-foreground shadow-lg"
        style={{ transform: `translateX(${x}px)`, transition: drag ? "none" : "transform .25s ease" }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
      </button>
    </div>
  );
}
