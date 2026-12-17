"use client";

/** Réponse à un message, comme WhatsApp : glisser un message vers la droite, aperçu au-dessus de la saisie, citation dans la bulle. */
import { useRef, useState } from "react";
import { CornerUpLeft, X } from "lucide-react";
import { useT } from "@/lib/i18n";

export type Quote = { id: string; name: string; text: string };

/** Citation en haut d'une bulle ; toucher renvoie au message cité */
export function QuotedBlock({ q, mine, color, onGo }: { q: Quote; mine: boolean; color?: string; onGo: (id: string) => void }) {
  const { tr } = useT();
  const c = color ?? (mine ? "#9fd3ff" : "#34a4f1");
  return (
    <span role="button" onClick={(e) => { e.stopPropagation(); onGo(q.id); }} className={`mb-1 flex min-w-[140px] cursor-pointer overflow-hidden rounded-lg ${mine ? "bg-white/15" : "bg-muted"}`}>
      <span aria-hidden className="w-1 shrink-0" style={{ background: c }} />
      <span className="min-w-0 px-2 py-1">
        <span className="block truncate text-[13px] font-semibold" style={{ color: c }}>{q.name}</span>
        <span className={`block truncate text-[13.5px] ${mine ? "text-white/80" : "text-muted-foreground"}`}>{q.text ? tr(q.text) : tr("Message not available")}</span>
      </span>
    </span>
  );
}

/** Aperçu de la réponse en cours, au-dessus du champ de saisie */
export function ReplyBar({ q, onClose }: { q: Quote; onClose: () => void }) {
  const { tr } = useT();
  return (
    <div className="mb-1.5 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 shadow-sm">
      <span aria-hidden className="h-9 w-1 shrink-0 rounded-full bg-[#34a4f1]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold text-[#34a4f1]">{q.name}</span>
        <span className="block truncate text-[14px] text-muted-foreground">{tr(q.text)}</span>
      </span>
      <button onClick={onClose} aria-label={tr("Cancel")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-[18px]" /></button>
    </div>
  );
}

/** Ligne de message qui suit le doigt vers la droite ; au-delà de 64 px, lance la réponse */
export function SwipeRow({ onReply, children, className = "" }: { onReply: () => void; children: React.ReactNode; className?: string }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const horiz = useRef(false);
  const [dx, setDx] = useState(0);
  return (
    <div
      className={`relative ${className}`}
      onTouchStart={(e) => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY }; horiz.current = false; }}
      onTouchMove={(e) => {
        const s = start.current; if (!s) return;
        const t = e.touches[0], mx = t.clientX - s.x, my = t.clientY - s.y;
        if (!horiz.current) { if (Math.abs(my) > 12 && Math.abs(my) > Math.abs(mx)) { start.current = null; return; } if (mx > 12 && mx > Math.abs(my) * 1.5) horiz.current = true; else return; }
        setDx(Math.max(0, Math.min(mx, 90)));
      }}
      onTouchEnd={() => { if (horiz.current && dx >= 64) { onReply(); try { navigator.vibrate?.(15); } catch { /* sans vibration */ } } start.current = null; horiz.current = false; setDx(0); }}
      onTouchCancel={() => { start.current = null; horiz.current = false; setDx(0); }}
    >
      {dx > 8 && <span aria-hidden style={{ opacity: Math.min(1, dx / 64) }} className="pointer-events-none absolute left-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-muted text-muted-foreground"><CornerUpLeft className="size-[18px]" /></span>}
      <div style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? "none" : "transform .18s" }}>{children}</div>
    </div>
  );
}
