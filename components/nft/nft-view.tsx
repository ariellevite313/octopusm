"use client";

/**
 * NFT (Solana) : le marché d'OM (NFT en vente, achat en SOL ou USDC), les collections populaires,
 * et mes NFT (mettre en vente, retirer, voir les offres reçues).
 */
import { useCallback, useEffect, useState } from "react";
import { Segmented } from "@/components/motion/moments";
import { NftExplore } from "@/components/nft/nft-explore";
import { NftCreate } from "@/components/nft/nft-create";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { SolanaMark } from "@/components/shared/solana-mark";
import { useT } from "@/lib/i18n";
import { nftTx } from "@/lib/nft/client";
import { NftCard, PriceInput, Sheet, fmtPrice, type Cur } from "@/components/nft/nft-ui";

type Listing = { id: string; mint: string; seller: string; price: number; currency: string; name: string | null; image: string | null; collection: string | null; collection_name: string | null; likes: number; liked: boolean };
type Mine = { mint: string; name: string; image: string | null; collection: string | null; compressed: boolean; listing: { id: string; price: number; currency: string; reserved_for: string | null } | null; offers: number };
type Col = { symbol: string; name: string; image: string | null; floorSol: number | null; volumeSol: number | null };
type Tab = "market" | "hot" | "mine" | "create";

const sol = (n: number | null) => (n == null ? "-" : n >= 100 ? n.toFixed(0) : n.toFixed(2));

export function NftView() {
  const { tr } = useT();
  const { walletAddress, isAuthenticated, walletType } = useAuth();
  const [tab, setTab] = useState<Tab>("market");
  // Lien direct vers un onglet (/nft?tab=create depuis le menu Créer)
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (t === "create" || t === "mine" || t === "hot") setTab(t); }, []);
  const [sort, setSort] = useState<"new" | "low" | "high">("new");
  const [market, setMarket] = useState<Listing[] | null>(null);
  const [mine, setMine] = useState<Mine[] | null>(null);
  const [mineErr, setMineErr] = useState<string | null>(null);
  const [hot, setHot] = useState<Col[] | null>(null);
  const [sell, setSell] = useState<Mine | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  const solanaWallet = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");

  useEffect(() => {
    setMarket(null);
    fetch(`/api/nft/listings?sort=${sort}`, { cache: "no-store" }).then((r) => r.json()).then((j) => setMarket(j.items ?? [])).catch(() => setMarket([]));
  }, [sort, rev]);
  useEffect(() => { if (tab === "hot" && !hot) fetch("/api/nft/trending").then((r) => r.json()).then((j) => setHot(j.items ?? [])).catch(() => setHot([])); }, [tab, hot]);
  const loadMine = useCallback(() => {
    fetch("/api/nft/mine", { cache: "no-store" }).then(async (r) => { const j = await r.json().catch(() => ({})); setMineErr(r.ok ? null : j.error ?? "Could not read your NFTs right now"); setMine(j.items ?? []); })
      .catch(() => { setMineErr("Could not read your NFTs right now"); setMine([]); });
  }, []);
  useEffect(() => { if (tab === "mine" && solanaWallet && !mine) loadMine(); }, [tab, solanaWallet, mine, loadMine]);

  async function cancel(n: Mine) {
    if (!n.listing) return;
    setBusy(n.mint);
    try { await nftTx("cancel", { listingId: n.listing.id }, walletType); toast.success(tr("Removed from sale")); loadMine(); setRev((x) => x + 1); }
    catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(null);
  }

  const spin = <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>;
  const empty = (t: string) => <p className="py-12 text-center text-sm text-muted-foreground">{t}</p>;
  return (
    <div className="space-y-4">
      <div className="px-1">
        <h1 className="flex items-center gap-2 text-[28px] font-bold tracking-tight">{tr("NFT")}<SolanaMark className="size-6" /></h1>
      </div>

      <Segmented className="lg:max-w-xl" value={tab} onChange={setTab} options={[{ value: "market", label: tr("For sale") }, { value: "hot", label: tr("Popular") }, { value: "mine", label: tr("My NFTs") }, { value: "create", label: tr("Create") }]} />

      {tab === "market" && (
        <>
          {/* Vitrine qui défile (démo tant qu'aucune vraie collection n'a de vente ou d'annonce) */}
          <NftExplore onDemo={() => document.getElementById("nft-demo")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
          <div className="flex gap-2">
            {(["new", "low", "high"] as const).map((k) => (
              <button key={k} onClick={() => setSort(k)} className={`h-9 rounded-full border px-4 text-[13px] font-bold ${sort === k ? "border-foreground bg-foreground text-background" : "border-border"}`}>
                {k === "new" ? tr("Newest") : k === "low" ? tr("Price: low") : tr("Price: high")}
              </button>
            ))}
          </div>
          {/* Collections présentes dans les ventes : un geste ouvre la page de la collection */}
          {market && market.some((l) => l.collection) && (
            <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4">
              {[...new Map(market.filter((l) => l.collection).map((l) => [l.collection!, l])).values()].map((l) => (
                <Link key={l.collection} href={`/nft/c/${l.collection}`} className="flex h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-card pl-1.5 pr-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <span className="size-8 overflow-hidden rounded-full bg-muted">{l.image && <img src={l.image} alt="" className="size-full object-cover" />}</span>
                  <span className="max-w-[140px] truncate text-[13px] font-bold">{l.collection_name ?? "Collection"}</span>
                </Link>
              ))}
            </div>
          )}
          {market === null ? spin : market.length === 0 ? (
            <div className="space-y-4">
              {empty(tr("No NFT for sale yet. List one from My NFTs."))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] lg:gap-5">
              {market.map((l) => (
                <NftCard key={l.id} href={`/nft/${l.mint}`} mint={l.mint} image={l.image} name={l.name ?? "NFT"} collection={l.collection_name}
                  price={fmtPrice(l.price, l.currency)} likes={l.likes} liked={l.liked} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === "hot" && (hot === null ? spin : hot.length === 0 ? empty(tr("Collections could not be loaded right now.")) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {hot.map((c) => (
            <a key={c.symbol} href={`https://magiceden.io/marketplace/${encodeURIComponent(c.symbol)}`} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-[20px] border border-border bg-card transition-colors hover:bg-muted/40">
              <div className="aspect-square bg-muted">{/* eslint-disable-next-line @next/next/no-img-element */}{c.image && <img src={c.image} alt="" loading="lazy" className="size-full object-cover" />}</div>
              <div className="p-3">
                <p className="flex items-center gap-1 truncate text-[14px] font-bold"><span className="truncate">{c.name}</span><ExternalLink className="size-3.5 shrink-0 text-muted-foreground" /></p>
                <p className="num mt-0.5 text-[12px] text-muted-foreground">{tr("Floor")} {sol(c.floorSol)} SOL</p>
              </div>
            </a>
          ))}
        </div>
      ))}

      {tab === "mine" && (!solanaWallet ? (
        <div className="rounded-[28px] border border-border bg-card p-6 text-center">
          <p className="text-[15px] text-muted-foreground">{tr("Connect a Solana wallet to see your NFTs.")}</p>
          <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="btn-primary mt-4 h-12 rounded-2xl px-6 text-[15px]">{tr("Connect Wallet")}</button>
        </div>
      ) : mine === null ? spin : mine.length === 0 ? empty(mineErr ? tr(mineErr) : tr("No NFT in this wallet.")) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] lg:gap-5">
          {mine.map((n) => {
            const sellable = !n.compressed;
            return (
              <NftCard
                key={n.mint} href={`/nft/${n.mint}`} mint={n.mint} image={n.image} name={n.name}
                price={n.listing ? fmtPrice(n.listing.price, n.listing.currency) : null}
                sub={n.listing ? (n.listing.reserved_for ? tr("Reserved for an accepted offer") : tr("Listed")) : n.offers ? tr("{n} offers", { n: n.offers }) : null}
                action={!sellable ? null : n.listing ? (
                  <button onClick={() => cancel(n)} disabled={busy === n.mint} className="h-10 w-full rounded-full border border-border text-[13px] font-bold">
                    {busy === n.mint ? <Mirage className="mx-auto size-4" /> : tr("Remove from sale")}
                  </button>
                ) : (
                  <button onClick={() => setSell(n)} className="h-10 w-full rounded-full bg-foreground text-[13px] font-bold text-background">{tr("Sell")}</button>
                )}
              />
            );
          })}
        </div>
      ))}

      {tab === "create" && <NftCreate onCreated={() => setMine(null)} />}

      {sell && <SellSheet nft={{ ...sell, collection: sell.collection }} onClose={() => setSell(null)} onDone={() => { setSell(null); loadMine(); setRev((x) => x + 1); }} />}
    </div>
  );
}

/** Mise en vente : prix en SOL ou USDC, puis signature dans le wallet. */
export function SellSheet({ nft, onClose, onDone }: { nft: { mint: string; name: string; image: string | null; collection?: string | null }; onClose: () => void; onDone: () => void }) {
  const { tr } = useT();
  const { walletType } = useAuth();
  const [price, setPrice] = useState("");
  const [cur, setCur] = useState<Cur>("SOL");
  const [busy, setBusy] = useState(false);
  // Règles de la collection : token accepté en plus de SOL et USDC, prix minimum du moment (en SOL)
  const [rules, setRules] = useState<{ payMint: string | null; paySymbol: string | null; floorNow: number | null; growthPct: number } | null>(null);
  useEffect(() => {
    if (!nft.collection) return;
    fetch(`/api/nft/collection/${nft.collection}/rules`).then((r) => r.json()).then((j) => setRules(j.rules ?? null)).catch(() => {});
  }, [nft.collection]);
  const token = rules?.payMint ? { mint: rules.payMint, symbol: rules.paySymbol || "TOKEN" } : null;
  const curLabel = token && cur === token.mint ? token.symbol : cur;
  const n = Number(price);
  const ok = Number.isFinite(n) && n > 0 && !(cur === "SOL" && rules?.floorNow != null && n < rules.floorNow);
  async function go() {
    setBusy(true);
    try {
      await nftTx("list", { mint: nft.mint, price: n, currency: cur }, walletType);
      toast.success(tr("Your NFT is for sale"));
      onDone();
    } catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(false);
  }
  return (
    <Sheet title={tr("Sell")} onClose={onClose}>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className="size-14 shrink-0 overflow-hidden rounded-2xl bg-muted">{nft.image && <img src={nft.image} alt="" className="size-full object-cover" />}</div>
        <p className="min-w-0 truncate text-[15px] font-bold">{nft.name}</p>
      </div>
      <div className="mt-4"><PriceInput value={price} onChange={setPrice} cur={cur} onCur={setCur} token={token} /></div>
      {rules?.floorNow != null && (
        <p className="mt-2 text-[13px] text-muted-foreground">{tr("Minimum price: {p} SOL", { p: rules.floorNow })}{rules.growthPct > 0 ? ` · ${tr("+{n}% per year", { n: rules.growthPct })}` : ""}</p>
      )}
      {ok && (
        <div className="mt-3 space-y-1 text-[13px]">
          <p className="flex justify-between text-muted-foreground"><span>{tr("OM fee")}</span><span className="num">1%</span></p>
          <p className="flex justify-between font-bold"><span>{tr("You receive at most")}</span><span className="num">{fmtPrice(n * 0.99, curLabel)}</span></p>
        </div>
      )}
      <button onClick={go} disabled={!ok || busy} className="mt-5 h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
        {busy ? <Mirage className="mx-auto size-5" /> : tr("List for sale")}
      </button>
    </Sheet>
  );
}
