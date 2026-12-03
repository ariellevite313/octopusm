"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page d'un NFT : image, propriétaire, prix, acheter (SOL ou USDC), faire une offre, like, signaler.
 * Le propriétaire met en vente, retire, accepte ou refuse les offres. Historique des ventes faites sur OM.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Flag } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { shortAddress } from "@/lib/format";
import { Mirage } from "@/components/shared/mirage";
import { nftTx } from "@/lib/nft/client";
import { CurIcon, LikeButton, PriceInput, Sheet, SlideToBuy, fmtPrice, type Cur } from "@/components/nft/nft-ui";
import { SellSheet } from "@/components/nft/nft-view";

type Offer = { id: string; buyer: string; price: number; currency: string; status: string; expires_at: string };
type Data = {
  asset: { mint: string; standard: string; owner: string; name: string; image: string | null; collection: string | null; collectionName: string | null; royaltyBps: number; frozen: boolean };
  listing: { id: string; seller: string; price: number; currency: string; currency_mint?: string; reserved_for: string | null; reserved_until: string | null } | null;
  offers: Offer[];
  sales: { seller: string; buyer: string; price: number; currency: string; sig: string; created_at: string }[];
  likes: number; liked: boolean; me: string | null; feeBps: number;
};

const left = (iso: string) => {
  const m = Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 60_000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

export function NftItem({ mint }: { mint: string }) {
  const { tr } = useT();
  const router = useRouter();
  const { walletType, isAuthenticated } = useAuth();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"buy" | "offer" | "sell" | "report" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [cur, setCur] = useState<Cur>("SOL");
  // Vente en USDC ou dans le token de la collection : payer avec du SOL converti juste avant (Jupiter)
  const [convert, setConvert] = useState(false);

  const load = useCallback(() => {
    fetch(`/api/nft/item/${mint}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "Could not read this NFT right now"); return; }
      setD(j); setErr(null);
    }).catch(() => setErr("Could not read this NFT right now"));
  }, [mint]);
  useEffect(() => { load(); }, [load]);

  const needLogin = () => { if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return true; } return false; };

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.success(tr(ok)); setSheet(null); load(); }
    catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(null);
  }

  if (err) return <p className="py-16 text-center text-sm text-muted-foreground">{tr(err)}</p>;
  if (!d) return <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>;

  const { asset, listing } = d;
  const mine = !!d.me && d.me === asset.owner;
  const reservedForMe = !!listing?.reserved_for && listing.reserved_for === d.me;
  const canBuy = !!listing && !mine && (!listing.reserved_for || reservedForMe);
  const myOffer = d.offers.find((o) => o.buyer === d.me && o.status === "open");
  const best = d.offers.filter((o) => o.status === "open")[0];
  const royalty = asset.royaltyBps / 100;

  async function postJson(url: string, body: unknown) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Something went wrong, please try again");
    return j;
  }

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
      <div className="lg:sticky lg:top-4">
        <button onClick={() => router.back()} aria-label={tr("Back")} className="mb-3 flex size-10 items-center justify-center rounded-full bg-muted"><ArrowLeft className="size-5" /></button>
        <div className="relative overflow-hidden rounded-[28px] border border-border bg-muted">
          <div className="relative aspect-square">{asset.image && <><img src={asset.image} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-xl" /><img src={asset.image} alt="" className="relative size-full object-contain" /></>}</div>
          <LikeButton mint={mint} liked={d.liked} likes={d.likes} className="absolute right-3 top-3 h-10" />
        </div>
      </div>

      <div className="mt-5 lg:mt-14">
        {asset.collectionName && (asset.collection ? <Link href={`/nft/c/${asset.collection}`} className="text-[14px] font-semibold text-muted-foreground underline-offset-2 hover:underline">{asset.collectionName}</Link> : <p className="text-[14px] font-semibold text-muted-foreground">{asset.collectionName}</p>)}
        <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight">{asset.name}</h1>
        <p className="mt-2 text-[14px] text-muted-foreground">
          {tr("Owned by")} <Link href={`/profile/${asset.owner}`} className="font-bold text-foreground">{mine ? tr("you") : shortAddress(asset.owner)}</Link>
          {royalty > 0 && <span> · {tr("{n}% royalty", { n: royalty })}</span>}
        </p>

        {/* Prix et actions */}
        <div className="mt-5 rounded-[24px] border border-border bg-card p-4">
          {listing ? (
            <>
              <p className="text-[13px] font-semibold text-muted-foreground">{listing.reserved_for ? (reservedForMe ? tr("Your offer was accepted") : tr("Reserved for an accepted offer")) : tr("Price")}</p>
              <p className="num mt-1 flex items-center gap-2 text-[30px] font-bold"><CurIcon cur={listing.currency} className="size-6" />{fmtPrice(listing.price, listing.currency)}</p>
            </>
          ) : (
            <>
              <p className="text-[13px] font-semibold text-muted-foreground">{best ? tr("Best offer") : tr("Not for sale")}</p>
              {best && <p className="num mt-1 flex items-center gap-2 text-[24px] font-bold"><CurIcon cur={best.currency} className="size-5" />{fmtPrice(best.price, best.currency)}</p>}
            </>
          )}

          <div className="mt-4 flex gap-2">
            {mine ? (
              listing ? (
                <button onClick={() => run("cancel", () => nftTx("cancel", { listingId: listing.id }, walletType), "Removed from sale")} disabled={!!busy} className="h-14 flex-1 rounded-full border border-border text-[15px] font-bold">
                  {busy === "cancel" ? <Mirage className="mx-auto size-5" /> : tr("Remove from sale")}
                </button>
              ) : (
                <button onClick={() => setSheet("sell")} className="h-14 flex-1 rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Sell")}</button>
              )
            ) : (
              <>
                {canBuy && <SlideToBuy label={tr("Slide to buy")} onDone={() => { if (!needLogin()) setSheet("buy"); }} />}
                {myOffer ? (
                  <button onClick={() => run("cancelOffer", () => postJson(`/api/nft/offers/${myOffer.id}`, { action: "cancel" }), "Offer cancelled")} disabled={!!busy} className="h-14 flex-1 rounded-full border border-border text-[15px] font-bold">
                    {busy === "cancelOffer" ? <Mirage className="mx-auto size-5" /> : tr("Cancel my offer")}
                  </button>
                ) : (
                  <button onClick={() => { if (!needLogin()) { setPrice(""); setCur(listing?.currency === "USDC" ? "USDC" : "SOL"); setSheet("offer"); } }} className={canBuy ? "flex size-[68px] shrink-0 flex-col items-center justify-center rounded-full border border-border text-[11px] font-bold leading-tight" : "h-14 flex-1 rounded-full bg-foreground text-[15px] font-bold text-background"}>{tr(canBuy ? "Offer" : "Make offer")}</button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Offres */}
        <div className="mt-6">
          <p className="text-[17px] font-bold">{tr("Offers")} <span className="num text-muted-foreground">{d.offers.length}</span></p>
          {d.offers.length === 0 ? <p className="mt-2 text-[14px] text-muted-foreground">{tr("No offer yet.")}</p> : (
            <ul className="mt-2 divide-y divide-border rounded-[20px] border border-border bg-card">
              {d.offers.map((o) => (
                <li key={o.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="num flex items-center gap-1.5 text-[15px] font-bold"><CurIcon cur={o.currency} className="size-4" />{fmtPrice(o.price, o.currency)}</p>
                    <p className="text-[12px] text-muted-foreground">
                      <Link href={`/profile/${o.buyer}`}>{o.buyer === d.me ? tr("you") : shortAddress(o.buyer)}</Link>
                      {" · "}{o.status === "accepted" ? tr("Accepted") : tr("Expires in {t}", { t: left(o.expires_at) })}
                    </p>
                  </div>
                  {mine && o.status === "open" && (
                    <>
                      <button onClick={() => run(`d:${o.id}`, () => postJson(`/api/nft/offers/${o.id}`, { action: "decline" }), "Offer declined")} disabled={!!busy} className="h-9 rounded-full border border-border px-3 text-[12px] font-bold">
                        {busy === `d:${o.id}` ? <Mirage className="mx-auto size-3.5" /> : tr("Decline")}
                      </button>
                      <button onClick={() => run(`a:${o.id}`, () => nftTx("list", { mint, offerId: o.id }, walletType), "Offer accepted. The buyer has 24 hours to pay.")} disabled={!!busy} className="h-9 rounded-full bg-foreground px-3 text-[12px] font-bold text-background">
                        {busy === `a:${o.id}` ? <Mirage className="mx-auto size-3.5" /> : tr("Accept")}
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Ventes sur OM */}
        <div className="mt-6">
          <p className="text-[17px] font-bold">{tr("Activity")}</p>
          {d.sales.length === 0 ? <p className="mt-2 text-[14px] text-muted-foreground">{tr("No sale on OM yet.")}</p> : (
            <ul className="mt-2 divide-y divide-border rounded-[20px] border border-border bg-card">
              {d.sales.map((s) => (
                <li key={s.sig} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                  <span className="min-w-0 truncate"><span className="font-bold">{tr("Sale")}</span> · {shortAddress(s.seller)} → {shortAddress(s.buyer)}</span>
                  <a href={`https://solscan.io/tx/${s.sig}`} target="_blank" rel="noopener noreferrer" className="num shrink-0 font-bold">{fmtPrice(s.price, s.currency)} · {ago(s.created_at)}</a>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!mine && (
          <button onClick={() => { if (!needLogin()) setSheet("report"); }} className="mt-6 flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><Flag className="size-4" />{tr("Report this NFT")}</button>
        )}
      </div>

      {sheet === "buy" && listing && (
        <Sheet title={tr("Buy now")} onClose={() => setSheet(null)}>
          <div className="flex items-center gap-3">
            <div className="size-14 shrink-0 overflow-hidden rounded-2xl bg-muted">{asset.image && <img src={asset.image} alt="" className="size-full object-cover" />}</div>
            <p className="min-w-0 truncate text-[15px] font-bold">{asset.name}</p>
          </div>
          <div className="mt-4 space-y-1.5 rounded-2xl bg-muted/50 p-4 text-[14px]">
            <p className="flex justify-between"><span className="text-muted-foreground">{tr("Price")}</span><span className="num font-bold">{fmtPrice(listing.price, listing.currency)}</span></p>
            <p className="flex justify-between text-muted-foreground"><span>{tr("Network fee")}</span><span className="num">~0.0001 SOL</span></p>
          </div>
          {listing.currency !== "SOL" && asset.collection && (
            <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-2xl border border-border px-4 py-3">
              <input type="checkbox" checked={convert} onChange={(e) => setConvert(e.target.checked)} className="size-5 accent-foreground" />
              <span className="text-[14px] font-semibold">{tr("Pay with SOL (converted first)")}</span>
            </label>
          )}
          <button onClick={() => run("buy", async () => {
            if (convert && asset.collection) {
              // 1. SOL vers la monnaie de la vente (un peu plus que le prix), 2. achat
              const j = await fetch(`/api/nft/collection/${asset.collection}/rules?convert=${listing.id}`).then((r) => r.json());
              if (!j.convert) throw new Error("Conversion unavailable right now");
              const { executeSwap, toRaw } = await import("@/lib/swap/client");
              await executeSwap({ inputMint: "So11111111111111111111111111111111111111112", outputMint: j.convert.mint, amount: toRaw(String(j.convert.solNeeded), 9) ?? "0", slippageBps: 200 }, walletType ?? "phantom");
            }
            return nftTx("buy", { listingId: listing.id }, walletType);
          }, "NFT bought. It is now in your wallet.")} disabled={!!busy} className="mt-5 h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background">
            {busy === "buy" ? <Mirage className="mx-auto size-5" /> : tr("Confirm purchase")}
          </button>
        </Sheet>
      )}

      {sheet === "offer" && (
        <Sheet title={tr("Make offer")} onClose={() => setSheet(null)}>
          <PriceInput value={price} onChange={setPrice} cur={cur} onCur={setCur} />
          <button
            onClick={() => run("offer", () => postJson("/api/nft/offers", { mint, price: Number(price), currency: cur }), "Offer sent")}
            disabled={!(Number(price) > 0) || !!busy}
            className="mt-5 h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40"
          >
            {busy === "offer" ? <Mirage className="mx-auto size-5" /> : tr("Send offer")}
          </button>
        </Sheet>
      )}

      {sheet === "sell" && <SellSheet nft={{ mint, name: asset.name, image: asset.image, collection: asset.collection }} onClose={() => setSheet(null)} onDone={() => { setSheet(null); load(); }} />}

      {sheet === "report" && (
        <Sheet title={tr("Report this NFT")} onClose={() => setSheet(null)}>
          <div className="space-y-2">
            {([["scam", "Scam"], ["copy", "Copy of another collection"], ["illegal", "Forbidden content"], ["other", "Other"]] as const).map(([k, label]) => (
              <button key={k} onClick={() => run(`r:${k}`, () => postJson("/api/nft/report", { mint, reason: k }), "Thanks, we will review it")} disabled={!!busy} className="flex h-12 w-full items-center justify-between rounded-2xl border border-border px-4 text-[14px] font-bold">
                {tr(label)}{busy === `r:${k}` && <Mirage className="size-4" />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
