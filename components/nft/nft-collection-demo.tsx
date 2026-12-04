"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Démo d'une collection lancée sur OM (la future collection Omero), comme la maquette validée :
 * bannière, avatar, pastilles, chiffres, onglets, recherche, grille d'items et barre d'achat. Rien n'est cliquable.
 */
import { Search, SlidersHorizontal } from "lucide-react";
import { useT } from "@/lib/i18n";
import { VerifiedTokenBadge } from "@/components/shared/verified-token-badge";
import { SolanaMark } from "@/components/shared/solana-mark";

const IMG = "/nft/omero-demo.png";
const BGS = ["#FFD9B0", "#BFDBFE", "#FDE68A", "#C4B5FD", "#BBF7D0", "#FECACA"];
const ITEMS = [[412, 903, "1.00"], [7731, 1204, "1.02"], [95, 41, "1.10"], [2208, 2650, "1.12"], [5120, 3320, "1.15"], [8844, 77, "1.80"]] as const;

export function NftCollectionDemo() {
  const { tr } = useT();
  const stats: [string, string, boolean?][] = [
    [tr("Floor price"), "1.00 SOL"], [tr("1D floor"), "+12.4%", true], [tr("Top offer"), "0.95 SOL"],
    [tr("24h volume"), "42 SOL"], [tr("Total volume"), "1.2K SOL"], [tr("Owners"), "3,812"],
  ];
  return (
    <div className="pointer-events-none select-none overflow-hidden rounded-[28px] border border-border bg-background" aria-hidden>
      <div className="relative h-[150px] bg-gradient-to-br from-[#FFD9B0] to-[#FF9F5A]">
        <span className="absolute right-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-bold text-white">{tr("Demo")}</span>
      </div>
      <div className="relative -mt-[34px] flex flex-col gap-3.5 px-4 pb-4">
        <div className="flex items-end gap-3">
          <div className="flex size-[72px] items-end justify-center overflow-hidden rounded-[20px] border-4 border-background bg-[#FFD9B0]"><img src={IMG} alt="" className="h-[60px] w-auto" /></div>
          <div className="flex items-center gap-1.5 pb-1"><span className="text-[24px] font-extrabold tracking-tight">Omero Inu</span><VerifiedTokenBadge className="size-5" /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {[tr("By OM"), `10,000 ${tr("items")}`, "Solana", `5% ${tr("creator fee")}`].map((p) => (
            <span key={p} className="flex h-8 items-center rounded-full border border-border bg-card px-3 text-[12px] font-semibold">{p}</span>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-x-2 gap-y-4 rounded-3xl border border-border bg-card p-4">
          {stats.map(([k, v, up]) => (
            <div key={k} className="min-w-0"><p className="truncate text-[12px] text-muted-foreground">{k}</p><p className={`num mt-0.5 text-[16px] font-bold ${up ? "text-up" : ""}`}>{v}</p></div>
          ))}
        </div>
        <div className="flex gap-1.5 overflow-hidden border-b border-border">
          {[tr("Items"), tr("Offers"), tr("Holders"), tr("Activity"), tr("Analytics")].map((t, i) => (
            <span key={t} className={`px-2.5 py-3 text-[14px] ${i === 0 ? "border-b-[3px] border-foreground font-bold" : "font-semibold text-muted-foreground"}`}>{t}</span>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="flex h-12 flex-1 items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 text-[14px] text-muted-foreground"><Search className="size-[18px]" />{tr("Search by item or trait")}</div>
          <div className="flex size-12 items-center justify-center rounded-2xl border border-border bg-card"><SlidersHorizontal className="size-5" /></div>
        </div>
        <p className="num text-[12px] font-semibold text-muted-foreground">10,000 {tr("items")} · 214 {tr("listed")}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {ITEMS.map(([id, rank, price], i) => (
            <div key={id} className="overflow-hidden rounded-[20px] border border-border bg-card">
              <div className="flex h-[150px] items-end justify-center" style={{ background: BGS[i] }}><img src={IMG} alt="" className="h-[132px] w-auto" /></div>
              <div className="flex flex-col gap-1.5 px-3 pb-3 pt-2.5">
                <div className="flex items-center justify-between"><span className="text-[14px] font-bold">Omero #{id}</span><span className="num rounded-lg bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">#{rank}</span></div>
                <div className="flex items-center gap-1.5"><SolanaMark className="size-4" /><span className="num text-[15px] font-bold">{price} SOL</span></div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1 flex flex-col gap-2.5 border-t border-border pt-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 items-center gap-3.5 rounded-2xl border border-border px-3"><span className="text-[18px] text-muted-foreground">-</span><span className="num text-[15px] font-bold">0</span><span className="text-[18px] text-muted-foreground">+</span></div>
            <div className="flex h-11 flex-1 items-center justify-between rounded-2xl border border-border px-3 text-[13px] text-muted-foreground"><span>{tr("Max per item")}</span><span className="num font-bold text-foreground">0 SOL</span></div>
          </div>
          <div className="flex gap-2.5">
            <span className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Buy floor")}</span>
            <span className="flex h-12 flex-1 items-center justify-center rounded-2xl border border-border text-[15px] font-bold">{tr("Collection offer")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
