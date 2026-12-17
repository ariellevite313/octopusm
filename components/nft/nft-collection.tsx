"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page d'une collection : bannière, avatar animé, stats du marché d'OM, onglets Items, Analytics, Offers, Activity, Holders,
 * et la barre « Buy floor » pour acheter les moins chers un par un.
 */
import { AddNfts } from "@/components/nft/nft-launch";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Minus, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { Mirage } from "@/components/shared/mirage";
import { nftTx } from "@/lib/nft/client";
import { ANIMS, type AnimId } from "@/lib/profile-anims";
import { ProfileAnim } from "@/components/profile/profile-anim";
import { RollingNumber } from "@/components/motion/moments";
import { CurIcon, NftCard, Sheet, fmtPrice } from "@/components/nft/nft-ui";

type Listing = { id: string; mint: string; seller: string; price: number; currency: string; name: string | null; image: string | null; likes: number; liked: boolean };
type Sale = { mint: string; seller: string; buyer: string; price: number; currency: string; name: string | null; image: string | null; sig: string; created_at: string };
type Offer = { id: string; mint: string; buyer: string; price: number; currency: string; created_at: string };
type Data = {
  info: { id: string; name: string; image: string | null; description: string | null; total: number; owners: number };
  stats: { floorSol: number | null; floorUsdc: number | null; listed: number; vol24Sol: number; volSol: number; sales: number; topOffer: { price: number; currency: string } | null };
  listings: Listing[]; sales: Sale[]; offers: Offer[]; holders: { owner: string; count: number }[]; anim: AnimId | null; canEdit: boolean;
  launch: { collection: string; name: string; image: string | null; banner: string | null; max_supply: number; minted: number; reserved: number; mine: boolean } | null;
  rules?: { payMint: string | null; paySymbol: string | null; floorSol: number | null; growthPct: number; floorNow: number | null } | null;
};
type Tab = "Items" | "Analytics" | "Offers" | "Activity" | "Holders";

const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
const num = (n: number) => n.toLocaleString("en-US");

export function NftCollection({ id }: { id: string }) {
  const { tr } = useT();
  const router = useRouter();
  const { walletType, isAuthenticated } = useAuth();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("Items");
  const [qty, setQty] = useState(1);
  const [buying, setBuying] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`/api/nft/collection/${id}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "Could not read this collection right now"); return; }
      setD(j); setErr(null);
    }).catch(() => setErr("Could not read this collection right now"));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Les moins chers en SOL d'abord pour « Buy floor »
  const floorList = useMemo(() => (d?.listings ?? []).filter((l) => l.currency === "SOL").sort((a, b) => a.price - b.price), [d]);
  const floorTotal = floorList.slice(0, qty).reduce((t, l) => t + Number(l.price), 0);

  async function buyFloor() {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    const picks = floorList.slice(0, qty);
    let ok = 0;
    for (let i = 0; i < picks.length; i++) {
      setBuying(`${i + 1}/${picks.length}`);
      try { await nftTx("buy", { listingId: picks[i].id }, walletType); ok++; }
      catch (e) { toast.error(tr((e as Error).message)); break; }
    }
    setBuying(null);
    if (ok) toast.success(tr("{n} NFT bought", { n: ok }));
    load();
  }

  async function setAnim(a: AnimId | null) {
    setBusy(a ?? "none");
    try {
      const r = await fetch(`/api/nft/collection/${id}/anim`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ anim: a }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Could not update right now");
      setPick(false); load();
    } catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(null);
  }

  if (err) return <p className="py-16 text-center text-sm text-muted-foreground">{tr(err)}</p>;
  if (!d) return <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>;
  const { info, stats } = d;
  const avatar = info.image
    ? <img src={info.image} alt="" className="size-[84px] rounded-full object-cover ring-4 ring-background" />
    : <span className="block size-[84px] rounded-full bg-muted ring-4 ring-background" />;
  const statRows: [string, React.ReactNode, string?][] = [
    [tr("Floor price"), stats.floorSol != null ? fmtPrice(stats.floorSol, "SOL") : stats.floorUsdc != null ? fmtPrice(stats.floorUsdc, "USDC") : "-"],
    [tr("Top offer"), stats.topOffer ? fmtPrice(stats.topOffer.price, stats.topOffer.currency) : "-"],
    [tr("24h volume"), fmtPrice(stats.vol24Sol, "SOL")],
    [tr("Total volume"), fmtPrice(stats.volSol, "SOL")],
    [tr("Listed"), num(stats.listed)],
    [tr("Owners"), info.owners ? num(info.owners) : "-"],
    ...(d.rules?.floorNow != null ? [[tr("Minimum price"), `${d.rules.floorNow} SOL${d.rules.growthPct ? ` · +${d.rules.growthPct}%/${tr("yr")}` : ""}`] as [string, React.ReactNode]] : []),
    ...(d.rules?.payMint ? [[tr("Pay with"), `SOL, USDC, ${d.rules.paySymbol ?? "token"}`] as [string, React.ReactNode]] : []),
  ];

  return (
    <div className="pb-28">
      {/* Bannière */}
      <div className="relative -mx-4 h-44 overflow-hidden bg-muted sm:mx-0 sm:rounded-[28px] lg:h-56">
        {d.launch?.banner ? <img src={d.launch.banner} alt="" className="size-full object-cover" />
          : info.image && <img src={info.image} alt="" className="size-full scale-125 object-cover opacity-80 blur-2xl" />}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background/90" />
        <button onClick={() => router.back()} aria-label={tr("Back")} className="absolute left-3 top-3 flex size-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md"><ArrowLeft className="size-5" /></button>
      </div>

      {/* Avatar, nom */}
      <div className="relative -mt-12 flex items-end gap-4 px-1">
        <ProfileAnim anim={d.anim} size={84}>{avatar}</ProfileAnim>
        <div className="min-w-0 flex-1 pb-1">
          <h1 className="truncate text-[26px] font-bold leading-tight tracking-tight">{info.name}</h1>
          <p className="num text-[13px] text-muted-foreground">{d.launch ? `${num(d.launch.minted)} / ${num(d.launch.max_supply)}` : num(info.total)} {tr("items")}</p>
        </div>
        {d.canEdit && (
          <button onClick={() => setRulesOpen(true)} className="mb-1 h-11 rounded-full border border-border px-4 text-[13px] font-bold">{tr("Rules")}</button>
        )}
        {d.canEdit && (
          <button onClick={() => setPick(true)} aria-label={tr("Avatar animation")} className="mb-1 flex size-11 items-center justify-center rounded-full border border-border"><Sparkles className="size-5" /></button>
        )}
      </div>
      {info.description && <p className="mt-3 line-clamp-3 max-w-3xl px-1 text-[14px] text-muted-foreground">{info.description}</p>}
      {/* Créateur : ajouter des NFT jusqu'au maximum */}
      {d.launch?.mine && d.launch.minted < d.launch.max_supply && (
        <details className="mt-4 rounded-[24px] border border-border bg-card p-4">
          <summary className="cursor-pointer text-[15px] font-bold">{tr("Add NFTs")} <span className="num font-semibold text-muted-foreground">· {num(d.launch.max_supply - d.launch.minted - d.launch.reserved)} {tr("left")}</span></summary>
          <div className="mt-3"><AddNfts launch={d.launch} onDone={() => setTimeout(() => window.location.reload(), 1500)} /></div>
        </details>
      )}

      {/* Stats */}
      <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-4 px-1 lg:grid-cols-6">
        {statRows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</p>
            <p className="num mt-0.5 truncate text-[16px] font-bold">{v}</p>
          </div>
        ))}
      </div>

      {/* Onglets */}
      <div className="scrollbar-none mt-6 flex gap-6 overflow-x-auto border-b border-border px-1">
        {(["Items", "Analytics", "Offers", "Activity", "Holders"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`shrink-0 border-b-2 py-3 text-[15px] font-bold ${tab === t ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>{tr(t)}</button>
        ))}
      </div>

      {tab === "Items" && (
        <>
          <p className="mt-5 flex items-center gap-2 px-1 text-[18px] font-bold">{tr("For sale")}<span className="num rounded-full bg-muted px-2.5 py-0.5 text-[12px]">{d.listings.length}</span></p>
          {d.listings.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{tr("Nothing for sale in this collection on OM yet.")}</p> : (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] lg:gap-5">
              {d.listings.map((l) => (
                <NftCard key={l.id} href={`/nft/${l.mint}`} mint={l.mint} image={l.image} name={l.name ?? "NFT"} collection={info.name} price={fmtPrice(l.price, l.currency)} likes={l.likes} liked={l.liked} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === "Analytics" && <Analytics sales={d.sales} />}

      {tab === "Offers" && (
        d.offers.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{tr("No offer yet.")}</p> : (
          <ul className="mt-4 divide-y divide-border rounded-[20px] border border-border bg-card">
            {d.offers.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <Link href={`/nft/${o.mint}`} className="num flex items-center gap-1.5 text-[15px] font-bold"><CurIcon cur={o.currency} className="size-4" />{fmtPrice(o.price, o.currency)}</Link>
                <span className="text-[12px] text-muted-foreground"><Link href={`/profile/${o.buyer}`}>{shortAddress(o.buyer)}</Link> · {ago(o.created_at)}</span>
              </li>
            ))}
          </ul>
        )
      )}

      {tab === "Activity" && (
        d.sales.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{tr("No sale on OM yet.")}</p> : (
          <ul className="mt-4 divide-y divide-border rounded-[20px] border border-border bg-card">
            {d.sales.slice(0, 60).map((s) => (
              <li key={s.sig} className="flex items-center gap-3 px-4 py-3">
                <Link href={`/nft/${s.mint}`} className="size-11 shrink-0 overflow-hidden rounded-xl bg-muted">{s.image && <img src={s.image} alt="" className="size-full object-cover" />}</Link>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-bold">{s.name ?? "NFT"}</p>
                  <p className="truncate text-[12px] text-muted-foreground">{shortAddress(s.seller)} → {shortAddress(s.buyer)}</p>
                </div>
                <a href={`https://solscan.io/tx/${s.sig}`} target="_blank" rel="noopener noreferrer" className="shrink-0 text-right">
                  <p className="num text-[14px] font-bold">{fmtPrice(s.price, s.currency)}</p>
                  <p className="text-[12px] text-muted-foreground">{ago(s.created_at)}</p>
                </a>
              </li>
            ))}
          </ul>
        )
      )}

      {tab === "Holders" && (
        d.holders.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{tr("Holders could not be loaded right now.")}</p> : (
          <ul className="mt-4 divide-y divide-border rounded-[20px] border border-border bg-card">
            {d.holders.map((h, i) => (
              <li key={h.owner} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-3"><span className="num w-6 text-[13px] text-muted-foreground">{i + 1}</span><Link href={`/profile/${h.owner}`} className="text-[14px] font-bold">{shortAddress(h.owner)}</Link></span>
                <span className="num text-[14px] font-bold">{num(h.count)}</span>
              </li>
            ))}
          </ul>
        )
      )}

      {/* Buy floor */}
      {floorList.length > 0 && (
        <div className="fixed inset-x-0 bottom-20 z-40 px-4 md:bottom-6">
          <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full border border-border bg-background/95 p-2 shadow-xl backdrop-blur-md">
            <div className="flex h-12 items-center rounded-full border border-border">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={tr("Less")} className="flex size-12 items-center justify-center"><Minus className="size-4" /></button>
              <RollingNumber value={qty} className="num w-6 justify-center text-center text-[16px] font-bold" />
              <button onClick={() => setQty((q) => Math.min(Math.min(10, floorList.length), q + 1))} aria-label={tr("More")} className="flex size-12 items-center justify-center"><Plus className="size-4" /></button>
            </div>
            <button onClick={buyFloor} disabled={!!buying} className="flex h-12 flex-1 items-center justify-between rounded-full bg-foreground pl-5 pr-2 text-background">
              <span className="text-left leading-tight">
                <span className="block text-[14px] font-bold">{buying ? tr("Buying {p}", { p: buying }) : tr("Buy floor")}</span>
                <span className="num block text-[11px] opacity-70">{tr("{n} items", { n: qty })} · {fmtPrice(floorTotal, "SOL")}</span>
              </span>
              <span className="flex size-9 items-center justify-center rounded-full bg-background text-foreground">{buying ? <Mirage className="size-4" /> : <ArrowLeft className="size-4 rotate-180" />}</span>
            </button>
          </div>
        </div>
      )}

      {rulesOpen && <RulesSheet id={id} rules={d.rules ?? null} onClose={() => setRulesOpen(false)} onDone={() => { setRulesOpen(false); load(); }} />}

      {pick && (
        <Sheet title={tr("Avatar animation")} onClose={() => setPick(false)}>
          <div className="grid grid-cols-3 gap-2">
            {ANIMS.map((a) => (
              <button key={a.id} onClick={() => setAnim(a.id)} disabled={!!busy} className={`flex flex-col items-center rounded-[18px] border p-3 ${d.anim === a.id ? "border-foreground" : "border-border"} bg-card`}>
                <span className="flex h-[76px] items-center justify-center"><ProfileAnim anim={a.id} size={42}>{info.image ? <img src={info.image} alt="" className="size-[42px] rounded-full object-cover" /> : <span className="block size-[42px] rounded-full bg-muted" />}</ProfileAnim></span>
                <span className="mt-1 truncate text-[12px] font-bold">{busy === a.id ? <Mirage className="size-3.5" /> : tr(a.label)}</span>
              </button>
            ))}
          </div>
          {d.anim && <button onClick={() => setAnim(null)} disabled={!!busy} className="mt-4 h-12 w-full rounded-full border border-border text-[14px] font-bold">{tr("No animation")}</button>}
        </Sheet>
      )}
    </div>
  );
}

/** Règles de la collection (autorité) : token de paiement, prix minimum en SOL et sa hausse par an. Le minimum ne peut que monter. */
function RulesSheet({ id, rules, onClose, onDone }: { id: string; rules: Data["rules"] | null; onClose: () => void; onDone: () => void }) {
  const { tr } = useT();
  const [pay, setPay] = useState(rules?.payMint ?? "");
  const [floor, setFloor] = useState(rules?.floorNow != null ? String(rules.floorNow) : "");
  const [growth, setGrowth] = useState(String(rules?.growthPct ?? 0));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { payMint: pay.trim() || null, growthPct: Number(growth) || 0 };
      if (floor.trim() && Number(floor) !== rules?.floorNow) body.floorSol = Number(floor);
      const r = await fetch(`/api/nft/collection/${id}/rules`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Could not update right now");
      toast.success(tr("Saved"));
      onDone();
    } catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(false);
  }
  const inp = "mt-1.5 h-12 w-full rounded-2xl border border-border bg-background px-4 text-[15px] outline-none focus:border-foreground";
  return (
    <Sheet title={tr("Collection rules")} onClose={onClose}>
      <label className="block text-[13px] font-semibold">{tr("Payment token (address)")}
        <input value={pay} onChange={(e) => setPay(e.target.value.trim())} placeholder={tr("Optional, in addition to SOL and USDC")} className={`${inp} font-mono text-[13px]`} />
      </label>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block text-[13px] font-semibold">{tr("Minimum price (SOL)")}
          <input value={floor} onChange={(e) => setFloor(e.target.value.replace(",", "."))} inputMode="decimal" placeholder="0.1" className={`${inp} num`} />
        </label>
        <label className="block text-[13px] font-semibold">{tr("Rise per year (%)")}
          <input value={growth} onChange={(e) => setGrowth(e.target.value.replace(",", "."))} inputMode="decimal" placeholder="10" className={`${inp} num`} />
        </label>
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">{tr("No NFT of this collection can be sold below this price on OM. The minimum and its yearly rise can only go up.")}</p>
      <button onClick={save} disabled={busy} className="mt-5 h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
        {busy ? <Mirage className="mx-auto size-5" /> : tr("Save")}
      </button>
    </Sheet>
  );
}

/** Graphique des ventes (prix de chaque vente en SOL) et volume par jour. */
function Analytics({ sales }: { sales: Sale[] }) {
  const { tr } = useT();
  const pts = sales.filter((s) => s.currency === "SOL").map((s) => ({ t: new Date(s.created_at).getTime(), p: Number(s.price) })).sort((a, b) => a.t - b.t);
  const days = new Map<string, number>();
  for (const s of pts) { const k = new Date(s.t).toISOString().slice(0, 10); days.set(k, (days.get(k) ?? 0) + s.p); }
  const vol = [...days.entries()].map(([day, v]) => ({ day: day.slice(5), v: Math.round(v * 100) / 100 }));
  if (pts.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">{tr("The chart fills in with the first sales on OM.")}</p>;
  const axis = { fontSize: 11, fill: "var(--muted-foreground)" };
  return (
    <div className="mt-5 space-y-6">
      <div>
        <p className="mb-2 px-1 text-[15px] font-bold">{tr("Sales")}</p>
        <div className="h-56 rounded-[20px] border border-border bg-card p-2">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 10, right: 10, bottom: 0, left: -10 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tick={axis} tickFormatter={(t) => new Date(t).toISOString().slice(5, 10)} />
              <YAxis dataKey="p" tick={axis} width={44} />
              <Tooltip formatter={(v) => [`${v} SOL`, tr("Price")]} labelFormatter={() => ""} />
              <Scatter data={pts} fill="var(--foreground)" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div>
        <p className="mb-2 px-1 text-[15px] font-bold">{tr("Daily volume")}</p>
        <div className="h-44 rounded-[20px] border border-border bg-card p-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={vol} margin={{ top: 10, right: 10, bottom: 0, left: -10 }}>
              <XAxis dataKey="day" tick={axis} />
              <YAxis tick={axis} width={44} />
              <Tooltip formatter={(v) => [`${v} SOL`, tr("Volume")]} />
              <Area type="monotone" dataKey="v" stroke="var(--foreground)" fill="var(--foreground)" fillOpacity={0.12} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
