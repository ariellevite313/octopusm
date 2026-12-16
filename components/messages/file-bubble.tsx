"use client";

/** Fichier dans un message, comme Telegram : rond avec l'icône, nom, taille et type ; toucher télécharge. */
import { useRef, useState } from "react";
import { FileText, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { extOf, FILE_ACCEPT, FILE_MAX, FILE_TYPES, fileSize, type ChatFile } from "@/lib/chat-files";

export function FileBubble({ f, mine }: { f: ChatFile; mine: boolean }) {
  return (
    <a href={`${f.url}?download=${encodeURIComponent(f.name)}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex min-w-[220px] items-center gap-3 py-1">
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-full ${mine ? "bg-white text-[#2b5278]" : "bg-[#34a4f1] text-white"}`}><FileText className="size-6" /></span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold">{f.name}</span>
        <span className={`block text-[13px] ${mine ? "text-white/70" : "text-muted-foreground"}`}>{fileSize(f.size)} · {extOf(f.name).toUpperCase()}</span>
      </span>
    </a>
  );
}

/** Bouton trombone : choisit un PDF ou un document (10 Mo au plus), le dépose, puis rend le fichier prêt à envoyer */
export function AttachButton({ onFile, className = "" }: { onFile: (f: ChatFile) => Promise<void> | void; className?: string }) {
  const { tr } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (input.current) input.current.value = "";
    if (!f) return;
    if (f.size > FILE_MAX) { toast.error(tr("File too large (max 10 MB)")); return; }
    if (!FILE_TYPES[extOf(f.name)]) { toast.error(tr("Only PDF and documents (Word, Excel, PowerPoint, text)")); return; }
    setBusy(true);
    const fd = new FormData();
    fd.append("file", f);
    const r = await fetch("/api/chat-files", { method: "POST", body: fd }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { setBusy(false); toast.error(tr(j?.error ?? "Could not upload right now")); return; }
    await onFile(j as ChatFile);
    setBusy(false);
  }
  return (
    <>
      <button onClick={() => input.current?.click()} disabled={busy} aria-label={tr("Attach a file")} className={`flex shrink-0 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-60 ${className}`}>
        {busy ? <Mirage className="size-5" /> : <Paperclip className="size-[23px] -rotate-45" />}
      </button>
      <input ref={input} type="file" accept={FILE_ACCEPT} className="hidden" onChange={pick} />
    </>
  );
}
