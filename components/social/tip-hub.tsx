"use client";

/** Tips réunis : un seul bouton en forme de tête d'Omero, une seule fenêtre pour OMERO, $WARREN et $AURA. */
import { useEffect, useRef, useState } from "react";
import { OmeroHeadIcon } from "@/components/shared/omero-head-icon";
import { WarrenTipSheet } from "@/components/warren/warren";
import { TipSheet } from "@/components/social/tip-sheet";
import { isSol, tipKinds, type TipKind } from "@/lib/social/tip-kinds";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { calmMotion } from "@/lib/ui/spring";

export function TipHub({ to, name, postId, replyId, onClose, onSent }: { to: string; name: string; postId?: string; replyId?: string; onClose: () => void; onSent?: (kind: TipKind, value: number) => void }) {
  const kinds = tipKinds(to, !!postId && !replyId);
  const [kind, setKind] = useState<TipKind>(kinds[0] ?? "warren");
  const pick = { kinds, onKind: setKind };
  return kind === "omero" && postId
    ? <TipSheet postId={postId} recipientName={name} pick={pick} onClose={onClose} onSent={(total) => onSent?.("omero", total)} />
    : <WarrenTipSheet key={kind} to={to} name={name} postId={postId} replyId={replyId} token={kind === "aura" ? "AURA" : "WARREN"} pick={pick} onClose={onClose} onSent={(v) => onSent?.(kind, v)} />;
}

/** Tête d'Omero : ouvre la fenêtre de tip (commentaires, profils, listes). `total` : $WARREN déjà reçus. */
export function OmeroTipButton({ to, name, postId, replyId, size = 21, variant = "icon", className = "", total = 0, tippedByMe = false }: { to: string; name: string; postId?: string; replyId?: string; size?: number; variant?: "icon" | "pill"; className?: string; total?: number; tippedByMe?: boolean }) {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const [open, setOpen] = useState(false);
  const [tipped, setTipped] = useState(tippedByMe);
  const [sum, setSum] = useState(total);
  useEffect(() => { setSum(total); }, [total]);
  const head = useRef<HTMLSpanElement>(null);
  const own = !!walletAddress && walletAddress === to;
  if (!isSol(to)) return null;
  const amount = sum > 0 && <WarrenSum n={sum} />;
  if (own) return variant === "pill" || !amount ? null : <span className={`flex shrink-0 items-center ${className}`}>{amount}</span>;
  const go = (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setOpen(true);
  };
  const sent = (kind: TipKind, v: number) => {
    setTipped(true);
    if (kind === "warren") setSum((n) => n + v);
    if (!calmMotion()) head.current?.animate([{ scale: "1" }, { scale: ".7" }, { scale: "1.35", rotate: "-10deg" }, { scale: ".95", rotate: "5deg" }, { scale: "1", rotate: "0deg" }], { duration: 560, easing: "ease-out" });
  };
  const icon = <span ref={head} className="inline-flex" style={{ width: variant === "pill" ? 18 : size, height: variant === "pill" ? 18 : size }}><OmeroHeadIcon filled={tipped} className="size-full" /></span>;
  return (
    <>
      {variant === "pill"
        ? <button onClick={go} className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted ${className}`}>{icon}{tr("Tip")}</button>
        : <button onClick={go} aria-label={tr("Send a tip")} className={`flex shrink-0 items-center gap-1 text-foreground ${className}`}>{icon}{amount}</button>}
      {open && <TipHub to={to} name={name} postId={postId} replyId={replyId} onSent={sent} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Quantité de $WARREN reçue, avec son logo */
export function WarrenSum({ n }: { n: number }) {
  const { tr } = useT();
  return (
    <span className="num flex items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-muted-foreground" title={tr("$WARREN received")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/warren.png" alt="$WARREN" className="size-[15px] object-contain" />{n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : Math.floor(n).toLocaleString("en-US")}
    </span>
  );
}
