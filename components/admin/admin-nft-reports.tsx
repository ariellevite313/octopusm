"use client";
/* eslint-disable @next/next/no-img-element */
/** NFT signalés : masquer la vente (elle disparaît du marché et ne peut plus être achetée) ou la remettre. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

type Item = { mint: string; count: number; reasons: Record<string, number>; last: string; listing: { id: string; name: string | null; image: string | null; seller: string; price: number; currency: string; status: string } | null };
const LABEL: Record<string, string> = { scam: "Scam", copy: "Copy of another collection", illegal: "Forbidden content", other: "Other" };

export function AdminNftReports() {
  const [items, setItems] = useState<Item[] | null>(null);
  const load = () => fetch("/api/admin/nft", { cache: "no-store" }).then((r) => r.json()).then((j) => setItems(j.items ?? [])).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  async function act(listingId: string, hide: boolean) {
    const r = await fetch("/api/admin/nft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listingId, hide }) });
    if (!r.ok) { toast.error("Failed"); return; }
    toast.success(hide ? "Listing hidden" : "Listing back online");
    load();
  }
  if (items === null) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No reported NFT.</p>;
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.mint} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
          <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-muted">{it.listing?.image && <img src={it.listing.image} alt="" className="size-full object-cover" />}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/nft/${it.mint}`} className="truncate text-[15px] font-bold underline">{it.listing?.name ?? it.mint.slice(0, 8)}</Link>
              <span className="text-[12px] text-muted-foreground">{it.count} report{it.count > 1 ? "s" : ""}{it.listing ? ` · ${it.listing.status}` : " · not for sale"}</span>
            </div>
            <ul className="mt-1 space-y-0.5 text-[13px]">{Object.entries(it.reasons).map(([k, n]) => <li key={k}>{LABEL[k] ?? k}: {n}</li>)}</ul>
            {it.listing && (
              <div className="mt-3 flex gap-2">
                {it.listing.status === "active"
                  ? <button onClick={() => act(it.listing!.id, true)} className="h-9 rounded-xl bg-foreground px-3 text-[13px] font-bold text-background">Hide listing</button>
                  : <button onClick={() => act(it.listing!.id, false)} className="h-9 rounded-xl bg-muted px-3 text-[13px] font-bold">Put back online</button>}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
