"use client";
/* eslint-disable @next/next/no-img-element */
/** Créer une squad : nom, description et adresse du token (Solana). Coûte 10 000 Omero ; il faut détenir au moins 1 $ du token. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";

type Tok = { symbol: string; name: string; logo: string | null; price: number | null; decimals: number };

export function SquadCreate({ initialMint = "" }: { initialMint?: string }) {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated, isAdmin } = useAuth();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [mint, setMint] = useState(initialMint);
  const [tok, setTok] = useState<Tok | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Aperçu du token dès qu'une adresse valide est collée
  useEffect(() => {
    setTok(null); setHeld(null);
    const m = mint.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)) return;
    let off = false;
    fetch(`/api/swap/token?mint=${m}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (off || !j?.token) return;
      setTok(j.token);
      if (j.balances && j.token.price) setHeld((Number(j.balances.token) / 10 ** j.token.decimals) * j.token.price);
    }).catch(() => {});
    return () => { off = true; };
  }, [mint]);

  async function create() {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setBusy(true);
    const r = await fetch("/api/squads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, description: desc, mint: mint.trim() }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) { toast.error(tr(j?.error ?? "Something went wrong")); return; }
    toast.success(tr("Squad created"));
    router.push(`/squads/${j.id}`);
  }

  const ok = name.trim().length >= 3 && !!tok && !busy;
  return (
    <div className="mx-auto max-w-xl px-4 pb-28">
      <div className="flex items-center gap-3 pt-3">
        <Link href="/squads" aria-label={tr("Back")} className="flex size-9 items-center justify-center rounded-full bg-muted/60"><ArrowLeft className="size-5" /></Link>
        <h1 className="text-[20px] font-bold">{tr("Create a squad")}</h1>
      </div>
      <label className="mt-5 block text-[14px] font-semibold">{tr("Squad name")}</label>
      <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} placeholder="OMERO GANG" className="font-squad mt-1.5 h-12 w-full rounded-2xl border border-border bg-transparent px-4 text-[16px] uppercase outline-none focus:border-foreground/40" />
      <label className="mt-4 block text-[14px] font-semibold">{tr("Token address")}</label>
      <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder={tr("Paste the token address (Solana)")} className="mt-1.5 h-12 w-full rounded-2xl border border-border bg-transparent px-4 text-[14px] outline-none focus:border-foreground/40" />
      {tok && (
        <div className="mt-2 flex items-center gap-3 rounded-2xl bg-muted/50 p-3">
          {tok.logo ? <img src={tok.logo} alt="" className="size-10 rounded-xl object-cover" /> : <span className="size-10 rounded-xl bg-muted" />}
          <span className="min-w-0 flex-1"><span className="block truncate font-bold">{tok.name}</span><span className="text-[13px] text-muted-foreground">${tok.symbol}</span></span>
          {held != null && <span className={`text-[13px] font-semibold ${held >= 10 ? "text-up" : "text-down"}`}>{tr("You hold")} ${held.toFixed(2)}</span>}
        </div>
      )}
      <label className="mt-4 block text-[14px] font-semibold">{tr("Description")}</label>
      <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 280))} rows={3} placeholder={tr("What is this squad about?")} className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-transparent p-4 text-[15px] outline-none focus:border-foreground/40" />
      <p className="mt-3 text-[13px] text-muted-foreground">{isAdmin ? tr("Admin: creating a squad is free. You need to hold at least $10 of the token.") : tr("Creating a squad costs 10,000 Omero. You need to hold at least $10 of the token.")}</p>
      <button onClick={create} disabled={!ok} className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-foreground text-[17px] font-bold text-background disabled:opacity-40">
        {busy && <Mirage className="size-4" />}{isAdmin ? tr("Create the squad") : tr("Create for 10,000 Omero")}
      </button>
    </div>
  );
}
