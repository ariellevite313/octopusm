"use client";

/** Badge Aido sur le profil, et pour le propriétaire du profil : relier ou retirer son compte Aido. */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Link2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { aidoProfileUrl } from "@/lib/aido-link";
import { AidoConnect } from "@/components/profile/aido-connect";

export function AidoBadge({ wallet, aido, handle }: { wallet: string; aido: string | null; handle: string | null }) {
  const { tr } = useT();
  const { walletAddress } = useAuth();
  const [linked, setLinked] = useState(aido);
  const [name, setName] = useState(handle);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const mine = !!walletAddress && (wallet.startsWith("0x") ? walletAddress.toLowerCase() === wallet.toLowerCase() : walletAddress === wallet);

  async function unlink() {
    setBusy(true);
    const r = await fetch("/api/aido-link", { method: "DELETE" }).catch(() => null);
    if (r?.ok) setLinked(null); else toast.error(tr("Could not remove the link, try again"));
    setBusy(false);
  }

  if (linked) return (
    <span className="inline-flex items-center gap-2">
      <a href={aidoProfileUrl(name)} target="_blank" rel="noopener noreferrer" title={name ? `Aido @${name}` : "Aido"} aria-label={name ? `Aido @${name}` : "Aido"}
        className="inline-flex items-center transition-opacity hover:opacity-70">
        {/* Logo Aido blanc sans fond : inversé en noir en mode clair */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/aido-logo.png" alt="Aido" className="size-6 invert dark:invert-0" />
      </a>
      {mine && <button onClick={unlink} disabled={busy} className="text-[12px] font-semibold text-muted-foreground underline">{tr("Unlink")}</button>}
    </span>
  );
  if (!mine) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[12px] font-bold text-foreground"><Link2 className="size-3.5" />{tr("Link my Aido account")}</button>
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label={tr("Link my Aido account")} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 sm:items-center">
          <div className="w-full max-w-md rounded-t-3xl bg-card p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[20px] font-bold text-foreground">{tr("Link my Aido account")}</h2>
              <button onClick={() => setOpen(false)} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full text-foreground hover:bg-muted"><X className="size-5" /></button>
            </div>
            <AidoConnect onLinked={(l) => { setLinked(l.aido_address); setName(l.aido_handle); setOpen(false); }} />
          </div>
        </div>, document.body)}
    </>
  );
}
