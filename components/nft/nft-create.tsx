"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Onglet « Créer » des NFT : créer son propre NFT (image, nom, description, royalties) directement dans son wallet,
 * et un aperçu de démo de ce que sera une collection lancée sur OM (bientôt).
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { nftTx } from "@/lib/nft/client";
import { NftCollectionDemo } from "@/components/nft/nft-collection-demo";

export function NftCreate({ onCreated }: { onCreated?: () => void }) {
  const { tr } = useT();
  const { walletType, walletAddress, isAuthenticated } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [royalty, setRoyalty] = useState(5);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false); // contre le double appui
  // L'aperçu local est libéré quand il change ou que la page se ferme
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const solana = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");

  function pick(f: File | null) {
    if (input.current) input.current.value = ""; // pour pouvoir rechoisir le même fichier
    if (!f) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast.error(tr("Use a JPG, PNG, WEBP or GIF image")); return; }
    if (f.size > 8 * 1024 * 1024) { toast.error(tr("File too large. Max 8MB.")); return; }
    setMade(null);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function create() {
    if (!solana) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    if (!file || !name.trim() || lock.current) return;
    lock.current = true;
    setBusy(true);
    setMade(null);
    try {
      const fd = new FormData();
      fd.set("file", file); fd.set("name", name.trim()); fd.set("description", desc.trim()); fd.set("royalty", String(royalty));
      const r = await nftTx("create", fd, walletType);
      setMade(r.mint ?? null);
      // Pas encore confirmée sur le réseau : on ne crie pas victoire trop tôt
      if (r.pending) toast(tr("Your NFT is still confirming. It will appear in My NFTs in a moment."));
      else toast.success(tr("Your NFT is created. It is now in your wallet."));
      setFile(null); setPreview(null); setName(""); setDesc("");
      onCreated?.();
    } catch (e) { toast.error(tr((e as Error).message)); }
    finally { lock.current = false; setBusy(false); }
  }

  return (
    <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      {/* Créer un NFT */}
      <div className="rounded-[28px] border border-border bg-card p-4 lg:sticky lg:top-4">
        <p className="text-[18px] font-bold">{tr("Create your NFT")}</p>
        <button onClick={() => input.current?.click()} className="mt-3 flex aspect-square w-full items-center justify-center overflow-hidden rounded-[22px] border border-dashed border-border bg-muted/40">
          {preview ? <img src={preview} alt="" className="size-full object-contain" /> : (
            <span className="flex flex-col items-center gap-2 text-muted-foreground"><ImagePlus className="size-8" /><span className="text-[13px] font-semibold">JPG, PNG, WEBP, GIF · 8MB</span></span>
          )}
        </button>
        <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 32))} placeholder={tr("Name")} className="mt-3 h-12 w-full rounded-2xl border border-border bg-background px-4 text-[15px] outline-none focus:border-foreground" />
        <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 500))} placeholder={tr("Description (optional)")} rows={3} className="mt-2 w-full resize-none rounded-2xl border border-border bg-background px-4 py-3 text-[15px] outline-none focus:border-foreground" />
        <div className="mt-3 flex items-center justify-between">
          <span className="text-[14px] font-semibold">{tr("Royalties on resales")}</span>
          <div className="flex gap-1">
            {[0, 2.5, 5, 10].map((v) => (
              <button key={v} onClick={() => setRoyalty(v)} className={`h-8 rounded-full px-3 text-[12px] font-bold ${royalty === v ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{v}%</button>
            ))}
          </div>
        </div>
        <button onClick={create} disabled={busy || (solana && (!file || !name.trim()))} className="mt-4 h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
          {busy ? <Mirage className="mx-auto size-5" /> : solana ? tr("Create NFT") : tr("Connect Wallet")}
        </button>
        {made && <Link href={`/nft/${made}`} className="mt-3 block text-center text-[14px] font-bold underline">{tr("See my NFT")}</Link>}
      </div>

      {/* Aperçu : une collection sur OM (démo) */}
      <div>
        <div className="flex items-center justify-between px-1">
          <p className="text-[18px] font-bold">{tr("Launch a collection")}</p>
          <span className="rounded-full bg-muted px-3 py-1 text-[12px] font-bold text-muted-foreground">{tr("Soon")}</span>
        </div>
        <div className="mt-3"><NftCollectionDemo /></div>
      </div>
    </div>
  );
}
