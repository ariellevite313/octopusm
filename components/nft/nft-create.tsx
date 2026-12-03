"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Onglet « Créer » des NFT : créer son propre NFT (image, nom, description, royalties) directement dans son wallet,
 * et un aperçu de démo de ce que sera une collection lancée sur OM (bientôt).
 */
import { useRef, useState } from "react";
import Link from "next/link";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { nftTx } from "@/lib/nft/client";
import { NftCard } from "@/components/nft/nft-ui";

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
  const solana = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");

  function pick(f: File | null) {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { toast.error(tr("File too large. Max 10MB.")); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function create() {
    if (!solana) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    if (!file || !name.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file); fd.set("name", name.trim()); fd.set("description", desc.trim()); fd.set("royalty", String(royalty));
      const r = await nftTx("create", fd, walletType);
      setMade(r.mint ?? null);
      toast.success(tr("Your NFT is created. It is now in your wallet."));
      setFile(null); setPreview(null); setName(""); setDesc("");
      onCreated?.();
    } catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(false);
  }

  return (
    <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      {/* Créer un NFT */}
      <div className="rounded-[28px] border border-border bg-card p-4 lg:sticky lg:top-4">
        <p className="text-[18px] font-bold">{tr("Create your NFT")}</p>
        <button onClick={() => input.current?.click()} className="mt-3 flex aspect-square w-full items-center justify-center overflow-hidden rounded-[22px] border border-dashed border-border bg-muted/40">
          {preview ? <img src={preview} alt="" className="size-full object-contain" /> : (
            <span className="flex flex-col items-center gap-2 text-muted-foreground"><ImagePlus className="size-8" /><span className="text-[13px] font-semibold">JPG, PNG, WEBP, GIF · 10MB</span></span>
          )}
        </button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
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
        <div className="mt-3 overflow-hidden rounded-[28px] border border-border bg-card">
          <div className="relative h-28 bg-gradient-to-br from-orange-300 via-orange-400 to-amber-200">
            <span className="absolute right-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-bold text-white">{tr("Demo")}</span>
          </div>
          <div className="-mt-9 flex items-end gap-3 px-4">
            <img src="/profile/omero-peek.png" alt="" className="size-[72px] rounded-full bg-orange-200 object-cover ring-4 ring-card" />
            <div className="pb-1">
              <p className="text-[18px] font-bold">Omero Inu</p>
              <p className="num text-[12px] text-muted-foreground">10,000 {tr("items")} · 5% {tr("royalty")}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 px-4 py-4">
            {([[tr("Floor price"), "0.42 SOL"], [tr("24h volume"), "12.0 SOL"], [tr("Owners"), "2,410"]] as const).map(([k, v]) => (
              <div key={k}><p className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</p><p className="num text-[15px] font-bold">{v}</p></div>
            ))}
          </div>
        </div>
        <div className="pointer-events-none mt-3 grid grid-cols-1 gap-4 opacity-95 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]" aria-hidden>
          {[["#412", "0.42 SOL", "Last sale 0.40 SOL"], ["#1337", "0.45 SOL", "Listed 2h ago"]].map(([n, p, sub]) => (
            <NftCard key={n} href="/nft" mint={`demo${n}`} image="/profile/omero-peek.png" name={`Omero Inu ${n}`} price={p} sub={sub} likes={n === "#412" ? 128 : 57} />
          ))}
        </div>
      </div>
    </div>
  );
}
