"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Lancer une collection NFT, étape par étape : nom, nombre de NFT (fixé pour toujours, 10 000 au plus), description,
 * image et bannière, puis lancement. Ensuite, le créateur ajoute ses NFT quand il veut, jusqu'au maximum :
 * jusqu'à 10 images à la fois (nom, numéro de série, caractéristiques pour chacune) ou une image copiée en 10 NFT.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ImagePlus, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { nftBatch } from "@/lib/nft/client";
import { prepNftImage } from "@/lib/nft/prep-image";
import { useCrop } from "@/components/shared/use-crop";

type Launch = { collection: string; name: string; image: string | null; banner: string | null; max_supply: number; minted: number; reserved: number };
type Trait = { trait_type: string; value: string };
type Row = { file: File; url: string; name: string; serial: string; traits: Trait[] };
const field = "h-12 w-full rounded-2xl border border-border bg-background px-4 text-[16px] outline-none focus:border-foreground sm:text-[15px]";
const MAX_SUPPLY = 10_000;

function Picker({ label, url, wide, onPick }: { label: string; url: string | null; wide?: boolean; onPick: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const { tr } = useT();
  const { crop, cropper } = useCrop();
  return (
    <>
      {cropper}
      <button type="button" onClick={() => ref.current?.click()} className={`flex w-full items-center justify-center overflow-hidden rounded-[20px] border border-dashed border-border bg-muted/40 ${wide ? "aspect-[3/1]" : "aspect-square max-w-[180px]"}`}>
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="flex flex-col items-center gap-1.5 p-3 text-center text-muted-foreground"><ImagePlus className="size-7" /><span className="text-[12px] font-semibold">{tr(label)}</span></span>}
      </button>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        // Recadrage : carré pour une image, 3:1 pour une bannière
        const c = await crop(f, { aspect: wide ? 3 : 1 });
        if (c) onPick(c);
      }} />
    </>
  );
}

function Traits({ value, onChange }: { value: Trait[]; onChange: (t: Trait[]) => void }) {
  const { tr } = useT();
  return (
    <div className="space-y-1.5">
      {value.map((t, i) => (
        <div key={i} className="flex gap-1.5">
          <input value={t.trait_type} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, trait_type: e.target.value.slice(0, 32) } : x)))} placeholder={tr("Trait (e.g. Background)")} className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:text-[14px]" />
          <input value={t.value} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, value: e.target.value.slice(0, 64) } : x)))} placeholder={tr("Value (e.g. Gold)")} className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:text-[14px]" />
          <button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={tr("Remove")} className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
        </div>
      ))}
      {value.length < 20 && <button type="button" onClick={() => onChange([...value, { trait_type: "", value: "" }])} className="flex items-center gap-1 text-[13px] font-bold text-muted-foreground hover:text-foreground"><Plus className="size-3.5" />{tr("Add a trait")}</button>}
    </div>
  );
}

/** Ajouter des NFT à une collection lancée (jusqu'à 10 à la fois). */
export function AddNfts({ launch, onDone }: { launch: Launch; onDone: () => void }) {
  const { tr } = useT();
  const { walletType } = useAuth();
  const left = Math.max(0, launch.max_supply - launch.minted - launch.reserved);
  const max = Math.min(10, left);
  const [mode, setMode] = useState<"each" | "copies">("each");
  const [rows, setRows] = useState<Row[]>([]);
  const [copy, setCopy] = useState<{ file: File; url: string } | null>(null);
  const [count, setCount] = useState(Math.min(10, max) || 1);
  const [name, setName] = useState(launch.name);
  const [traits, setTraits] = useState<Trait[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const many = useRef<HTMLInputElement>(null);
  const { crop, cropper } = useCrop();
  // Toucher une image pour la recadrer
  async function recrop(i: number) {
    const r = rows[i]; if (!r) return;
    const c = await crop(r.file, { aspect: 1 });
    if (c) setRows((x) => x.map((y, k) => (k === i ? { ...y, file: c, url: URL.createObjectURL(c) } : y)));
  }
  // Aperçus libérés seulement quand le panneau se ferme
  const urls = useRef<string[]>([]);
  useEffect(() => { urls.current = [...rows.map((r) => r.url), ...(copy ? [copy.url] : [])]; }, [rows, copy]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function addFiles(list: FileList | null) {
    if (!list) return;
    const room = max - rows.length;
    const out: Row[] = [];
    for (const f of [...list].slice(0, room)) {
      try { const p = await prepNftImage(f); out.push({ file: p, url: URL.createObjectURL(p), name: launch.name, serial: "", traits: [] }); }
      catch (e) { toast.error(tr((e as Error).message)); }
    }
    if (list.length > room) toast(tr("Up to {n} NFTs at a time", { n: max }));
    setRows((r) => [...r, ...out]);
  }

  async function submit() {
    const fd = new FormData();
    fd.set("mode", mode);
    if (mode === "each") {
      if (!rows.length) return;
      rows.forEach((r) => fd.append("files", r.file));
      fd.set("items", JSON.stringify(rows.map((r) => ({ name: r.name, serial: r.serial ? Number(r.serial) : null, attributes: r.traits }))));
    } else {
      if (!copy) return;
      fd.set("file", copy.file); fd.set("count", String(count)); fd.set("name", name); fd.set("attributes", JSON.stringify(traits));
    }
    setBusy(tr("Preparing…"));
    try {
      const r = await nftBatch(`/api/nft/launch/${launch.collection}/mint`, fd, walletType, (d, t) => setBusy(`${d}/${t}`));
      if (r.mints.length) toast.success(tr("{n} NFTs added to your collection", { n: r.mints.length }));
      if (r.pending) toast(tr("Some NFTs are still confirming. They will appear in a moment."));
      if (r.failed) toast.error(tr("{n} NFTs could not be created. Their places are given back.", { n: r.failed }));
      setRows([]); setCopy(null); onDone();
    } catch (e) { toast.error(tr((e as Error).message)); }
    finally { setBusy(null); }
  }

  if (!left) return <p className="rounded-2xl bg-muted/50 p-4 text-center text-[14px] font-semibold">{tr("This collection is complete")}</p>;
  return (
    <div className="space-y-3">
      {cropper}
      <div className="flex gap-1 rounded-full bg-muted p-1">
        {(["each", "copies"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`h-9 flex-1 rounded-full text-[13px] font-bold ${mode === m ? "bg-foreground text-background" : "text-muted-foreground"}`}>{tr(m === "each" ? "Different images" : "One image, copies")}</button>
        ))}
      </div>
      {mode === "each" ? (
        <>
          {rows.map((r, i) => (
            <div key={r.url} className="rounded-2xl border border-border p-3">
              <div className="flex gap-3">
                <button type="button" onClick={() => void recrop(i)} aria-label={tr("Edit image")} className="shrink-0"><img src={r.url} alt="" className="size-20 rounded-xl object-cover" /></button>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <input value={r.name} onChange={(e) => setRows((x) => x.map((y, k) => (k === i ? { ...y, name: e.target.value.slice(0, 28) } : y)))} placeholder={tr("Name")} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:text-[14px]" />
                  <input value={r.serial} inputMode="numeric" onChange={(e) => setRows((x) => x.map((y, k) => (k === i ? { ...y, serial: e.target.value.replace(/\D/g, "").slice(0, 5) } : y)))} placeholder={tr("Serial number (auto)")} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:text-[14px]" />
                </div>
                <button type="button" onClick={() => setRows((x) => x.filter((_, k) => k !== i))} aria-label={tr("Remove")} className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
              </div>
              <div className="mt-2"><Traits value={r.traits} onChange={(t) => setRows((x) => x.map((y, k) => (k === i ? { ...y, traits: t } : y)))} /></div>
            </div>
          ))}
          {rows.length < max && (
            <button type="button" onClick={() => many.current?.click()} className="flex h-24 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-muted/40 text-[14px] font-semibold text-muted-foreground">
              <ImagePlus className="size-5" />{tr("Add images ({n} max)", { n: max - rows.length })}
            </button>
          )}
          <input ref={many} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
        </>
      ) : (
        <div className="space-y-2.5">
          <Picker label="Image to copy" url={copy?.url ?? null} onPick={(f) => setCopy({ file: f, url: URL.createObjectURL(f) })} />
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 28))} placeholder={tr("Name")} className={field} />
          <div className="flex items-center justify-between rounded-2xl border border-border px-4 py-2.5">
            <span className="text-[14px] font-semibold">{tr("Number of copies")}</span>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setCount((c) => Math.max(1, c - 1))} className="size-9 rounded-full bg-muted text-[18px] font-bold">-</button>
              <span className="num w-6 text-center text-[16px] font-bold">{count}</span>
              <button type="button" onClick={() => setCount((c) => Math.min(max, c + 1))} className="size-9 rounded-full bg-muted text-[18px] font-bold">+</button>
            </div>
          </div>
          <p className="text-[12px] text-muted-foreground">{tr("Each copy is a separate NFT with its own serial number, and counts in the total.")}</p>
          <Traits value={traits} onChange={setTraits} />
        </div>
      )}
      <button type="button" onClick={submit} disabled={!!busy || (mode === "each" ? !rows.length : !copy)} className="h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
        {busy ? <span className="flex items-center justify-center gap-2"><Mirage className="size-5" />{busy}</span> : tr("Create {n} NFTs", { n: mode === "each" ? rows.length : count })}
      </button>
    </div>
  );
}

/** Mes collections, et le lancement d'une nouvelle (étape par étape). */
export function NftLaunch() {
  const { tr } = useT();
  const { walletType, walletAddress, isAuthenticated } = useAuth();
  const solana = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");
  const [mine, setMine] = useState<Launch[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [wizard, setWizard] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [supply, setSupply] = useState("");
  const [desc, setDesc] = useState("");
  const [logo, setLogo] = useState<File | null>(null);
  const [banner, setBanner] = useState<File | null>(null);
  const [royalty, setRoyalty] = useState(5);
  const [busy, setBusy] = useState(false);
  const logoUrl = useUrl(logo), bannerUrl = useUrl(banner);

  const load = useCallback(() => { if (solana) fetch("/api/nft/launch").then((r) => (r.ok ? r.json() : null)).then((j) => setMine(j?.collections ?? [])).catch(() => setMine([])); }, [solana]);
  useEffect(() => { load(); }, [load]);

  const n = Math.floor(Number(supply));
  const steps = [
    { title: tr("Collection name"), ok: !!name.trim() },
    { title: tr("Number of NFTs"), ok: Number.isFinite(n) && n >= 1 && n <= MAX_SUPPLY },
    { title: tr("Description"), ok: true },
    { title: tr("Image and banner"), ok: !!logo },
    { title: tr("Launch"), ok: true },
  ];

  async function launch() {
    if (!logo) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("name", name.trim()); fd.set("description", desc.trim()); fd.set("max_supply", String(n)); fd.set("royalty", String(royalty));
      fd.set("image", logo); if (banner) fd.set("banner", banner);
      const r = await nftBatch("/api/nft/launch", fd, walletType);
      toast.success(r.pending ? tr("Your collection is confirming. It will appear in a moment.") : tr("Your collection is live. Add your NFTs now."));
      setWizard(false); setStep(0); setName(""); setSupply(""); setDesc(""); setLogo(null); setBanner(null);
      setTimeout(load, 1500);
      if (r.mints[0]) setOpen(r.mints[0]);
    } catch (e) { toast.error(tr((e as Error).message)); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <p className="text-[18px] font-bold">{tr("Collections")}</p>
        {!wizard && <button onClick={() => (solana ? setWizard(true) : window.dispatchEvent(new CustomEvent("open-wallet-connect")))} className="flex h-10 items-center gap-1.5 rounded-full bg-foreground px-4 text-[14px] font-bold text-background"><Plus className="size-4" />{tr("Launch a collection")}</button>}
      </div>

      {wizard && (
        <div className="rounded-[28px] border border-border bg-card p-4">
          <div className="flex items-center gap-2">
            <button onClick={() => (step ? setStep(step - 1) : setWizard(false))} aria-label={tr("Back")} className="flex size-9 items-center justify-center rounded-full hover:bg-muted"><ChevronLeft className="size-5" /></button>
            <p className="flex-1 text-[16px] font-bold">{steps[step].title}</p>
            <span className="num text-[13px] font-semibold text-muted-foreground">{step + 1}/{steps.length}</span>
          </div>
          <div className="mt-2 flex gap-1">{steps.map((_, i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-foreground" : "bg-muted"}`} />)}</div>

          <div className="mt-4 space-y-3">
            {step === 0 && <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 32))} placeholder={tr("Collection name")} className={field} />}
            {step === 1 && (
              <>
                <input autoFocus value={supply} inputMode="numeric" onChange={(e) => setSupply(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder={tr("Number of NFTs (1 to 10,000)")} className={field} />
                {n > MAX_SUPPLY && <p className="text-[13px] font-semibold text-down">{tr("10,000 NFTs maximum")}</p>}
                <p className="rounded-2xl bg-muted/60 p-3 text-[13px] text-muted-foreground">{tr("This number is fixed forever: it can never be changed after the launch. You add your NFTs whenever you want, until you reach it.")}</p>
              </>
            )}
            {step === 2 && <textarea autoFocus value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 1000))} rows={5} placeholder={tr("Describe your collection (optional)")} className="w-full resize-none rounded-2xl border border-border bg-background px-4 py-3 text-[16px] outline-none focus:border-foreground sm:text-[15px]" />}
            {step === 3 && (
              <>
                <p className="text-[13px] font-semibold text-muted-foreground">{tr("Collection image")}</p>
                <Picker label="Square image" url={logoUrl} onPick={setLogo} />
                <p className="pt-1 text-[13px] font-semibold text-muted-foreground">{tr("Banner (optional)")}</p>
                <Picker label="Wide image" url={bannerUrl} wide onPick={setBanner} />
              </>
            )}
            {step === 4 && (
              <>
                <div className="overflow-hidden rounded-[22px] border border-border">
                  <div className="aspect-[3/1] bg-muted">{bannerUrl && <img src={bannerUrl} alt="" className="size-full object-cover" />}</div>
                  <div className="-mt-8 flex items-end gap-3 px-4 pb-4">
                    {logoUrl && <img src={logoUrl} alt="" className="size-16 rounded-2xl border-4 border-card object-cover" />}
                    <div className="min-w-0 pb-1"><p className="truncate text-[17px] font-bold">{name}</p><p className="num text-[13px] text-muted-foreground">{n.toLocaleString()} NFTs</p></div>
                  </div>
                  {desc && <p className="px-4 pb-4 text-[14px] text-muted-foreground">{desc}</p>}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold">{tr("Royalties on resales")}</span>
                  <div className="flex gap-1">{[0, 2.5, 5, 10].map((v) => <button key={v} type="button" onClick={() => setRoyalty(v)} className={`h-8 rounded-full px-3 text-[12px] font-bold ${royalty === v ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{v}%</button>)}</div>
                </div>
              </>
            )}
          </div>
          <button type="button" disabled={!steps[step].ok || busy} onClick={() => (step < steps.length - 1 ? setStep(step + 1) : launch())} className="mt-4 h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
            {busy ? <Mirage className="mx-auto size-5" /> : step < steps.length - 1 ? tr("Next") : tr("Launch the collection")}
          </button>
        </div>
      )}

      {mine?.map((c) => (
        <div key={c.collection} className="rounded-[24px] border border-border bg-card p-3">
          <div className="flex items-center gap-3">
            <span className="size-14 shrink-0 overflow-hidden rounded-2xl bg-muted">{c.image && <img src={c.image} alt="" className="size-full object-cover" />}</span>
            <div className="min-w-0 flex-1">
              <Link href={`/nft/c/${c.collection}`} className="block truncate text-[15px] font-bold hover:underline">{c.name}</Link>
              <p className="num text-[13px] text-muted-foreground">{c.minted.toLocaleString()} / {c.max_supply.toLocaleString()} NFTs</p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, (c.minted / c.max_supply) * 100)}%` }} /></div>
            </div>
            {c.minted < c.max_supply && <button onClick={() => setOpen(open === c.collection ? null : c.collection)} className="h-9 shrink-0 rounded-full bg-muted px-3 text-[13px] font-bold">{open === c.collection ? tr("Close") : tr("Add NFTs")}</button>}
          </div>
          {open === c.collection && <div className="mt-3"><AddNfts launch={c} onDone={() => { setTimeout(load, 1500); }} /></div>}
        </div>
      ))}
      {solana && mine?.length === 0 && !wizard && <p className="rounded-[24px] border border-dashed border-border p-6 text-center text-[14px] text-muted-foreground">{tr("Launch your collection: choose its name and its number of NFTs, then add your NFTs one by one or 10 at a time.")}</p>}
    </div>
  );
}

function useUrl(f: File | null) {
  const [u, setU] = useState<string | null>(null);
  useEffect(() => { if (!f) { setU(null); return; } const x = URL.createObjectURL(f); setU(x); return () => URL.revokeObjectURL(x); }, [f]);
  return u;
}
