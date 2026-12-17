"use client";

/**
 * Bouton « Retirer » visible seulement des admins : retire un projet du hackathon, une squad ou une app de l'OM Store,
 * après confirmation. `compact` : petit rond posé sur une carte.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";

type Kind = "hackathon" | "squad" | "store" | "wallet";
const TITLE: Record<Kind, string> = { hackathon: "Remove this project from the hackathon?", squad: "Remove this squad?", store: "Remove this app from the OM Store?", wallet: "Remove this account from all leaderboards?" };

export function AdminRemove({ kind, id, name, compact = false, onDone, className = "", label }: { kind: Kind; id: string; name?: string; compact?: boolean; onDone?: () => void; className?: string; label?: string }) {
  const { isAdmin } = useAuth();
  const { tr } = useT();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!isAdmin) return null;
  async function go() {
    setBusy(true);
    const r = await fetch("/api/admin/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { toast.error(tr("Something went wrong")); return; }
    setAsk(false);
    toast.success(tr("Removed"));
    onDone?.();
  }
  const stop = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
  return (
    <>
      {compact ? (
        <button onClick={(e) => { stop(e); setAsk(true); }} aria-label={tr("Remove")} title={tr("Remove")} className={`flex size-8 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur hover:bg-down ${className}`}><Trash2 className="size-4" /></button>
      ) : (
        <button onClick={(e) => { stop(e); setAsk(true); }} className={`flex h-10 items-center gap-2 rounded-full border border-down/40 px-4 text-[14px] font-semibold text-down hover:bg-down/10 ${className}`}><Trash2 className="size-4" />{tr(label ?? "Remove (admin)")}</button>
      )}
      {/* Dans le body : sinon un parent (transform, z-index) le faisait passer sous le menu du bas */}
      {ask && typeof document !== "undefined" && createPortal(
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 sm:items-center" onClick={(e) => { stop(e); setAsk(false); }}>
          <div onClick={stop} className="w-full max-w-sm rounded-t-[22px] bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[22px]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[17px] font-bold leading-snug">{tr(TITLE[kind])}</p>
              <button onClick={() => setAsk(false)} aria-label={tr("Close")} className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
            </div>
            {name && <p className="mt-1 truncate text-[14px] text-muted-foreground">{name}</p>}
            <p className="mt-2 text-[13.5px] text-muted-foreground">{tr("It disappears from the site for everyone. It is not deleted: it can be put back from the database.")}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={() => setAsk(false)} className="h-11 rounded-full bg-muted text-[15px] font-semibold">{tr("Cancel")}</button>
              <button onClick={go} disabled={busy} className="flex h-11 items-center justify-center gap-2 rounded-full bg-down text-[15px] font-bold text-white disabled:opacity-50">{busy && <Mirage className="size-4" />}{tr("Remove")}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
