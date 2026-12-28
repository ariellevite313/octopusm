"use client";

/** « Supprimer pour tout le monde » dans la feuille d'un message, avec une confirmation juste en dessous */
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useT } from "@/lib/i18n";

export function DeleteRow({ onDelete }: { onDelete: () => Promise<void> }) {
  const { tr } = useT();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sure) return (
    <button onClick={() => setSure(true)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-down hover:bg-muted"><Trash2 className="size-5" />{tr("Delete for everyone")}</button>
  );
  return (
    <div className="mt-1 rounded-2xl bg-muted p-3">
      <p className="text-[14.5px]">{tr("This message will be removed for everyone. This cannot be undone.")}</p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => setSure(false)} disabled={busy} className="h-11 flex-1 rounded-xl bg-background text-[15px] font-semibold disabled:opacity-50">{tr("Cancel")}</button>
        <button onClick={async () => { setBusy(true); await onDelete(); setBusy(false); }} disabled={busy} className="h-11 flex-1 rounded-xl bg-foreground text-[15px] font-semibold text-background disabled:opacity-50">{tr("Delete")}</button>
      </div>
    </div>
  );
}
