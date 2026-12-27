"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Page « Bordures » : les bordures d'avatar gagnées en tradant sur OM, rangées par rareté.
 * En haut, celle qu'on porte ; onglets Toutes / Débloquées / Verrouillées ; une bordure débloquée se porte d'un appui,
 * une verrouillée montre l'exploit à faire et où on en est.
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { TradeBorderWrap } from "@/components/profile/trade-border";
import { EMPTY_STATS, TIERS, TIER_COLOR, TRADE_BORDERS, borderOf, reqText, type BorderTier, type TradeStats } from "@/lib/trade-borders";

type Data = { stats: TradeStats; unlocked: string[]; equipped: string | null };
const TIER_NAME: Record<BorderTier, string> = { legendary: "Legendary", epic: "Epic", rare: "Rare", common: "Common" };

function Face({ avatar, size }: { avatar: string | null; size: number }) {
  return avatar
    ? <img src={thumb(avatar, size)} alt="" className="rounded-full object-cover" style={{ width: size, height: size }} />
    : <span className="block rounded-full bg-muted" style={{ width: size, height: size }} />;
}

export function BordersSheet({ avatar, onClose }: { avatar: string | null; onClose: () => void }) {
  const { tr } = useT();
  const [d, setD] = useState<Data | null>(null);
  const [tab, setTab] = useState<"all" | "unlocked" | "locked">("all");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/profile/borders").then((r) => (r.ok ? r.json() : null)).then((j: Data | null) => setD(j ?? { stats: EMPTY_STATS, unlocked: [], equipped: null })).catch(() => setD({ stats: EMPTY_STATS, unlocked: [], equipped: null }));
  }, []);
  useEffect(() => { load(); }, [load]);

  const equip = async (id: string | null) => {
    if (busy) return;
    setBusy(id ?? "none");
    const r = await fetch("/api/profile/borders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ border: id }) }).then((x) => x.json()).catch(() => ({ error: "Could not update right now" }));
    setBusy(null);
    if (r.error) { toast.error(tr(r.error)); return; }
    setD((x) => (x ? { ...x, equipped: id } : x));
    toast.success(id ? tr("Border equipped") : tr("Border removed"));
  };

  if (typeof document === "undefined") return null;
  const unlocked = new Set(d?.unlocked ?? []);
  const eq = borderOf(d?.equipped);
  const list = TRADE_BORDERS.filter((b) => (tab === "all" ? true : tab === "unlocked" ? unlocked.has(b.id) : !unlocked.has(b.id)));
  const count = { all: TRADE_BORDERS.length, unlocked: unlocked.size, locked: TRADE_BORDERS.length - unlocked.size };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex justify-center bg-background md:bg-black/60 md:p-6" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className="flex h-full w-full max-w-md flex-col overflow-hidden bg-background md:rounded-[28px] md:border md:border-border">
        <div className="relative flex h-14 shrink-0 items-center justify-center">
          <button onClick={onClose} aria-label={tr("Back")} className="absolute left-2 flex size-10 items-center justify-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></button>
          <span className="text-[17px] font-bold">{tr("Borders")}</span>
        </div>

        {!d ? <div className="flex flex-1 items-center justify-center"><Mirage className="size-5 text-muted-foreground" /></div> : (
          <div className="flex-1 overflow-y-auto px-4 pb-10 scrollbar-none">
            {/* Celle qu'on porte */}
            <div className="flex items-center gap-4 rounded-[24px] bg-muted/60 p-4">
              <span className="flex size-[72px] shrink-0 items-center justify-center"><TradeBorderWrap id={eq?.id} size={56}><Face avatar={avatar} size={56} /></TradeBorderWrap></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-bold">{eq ? eq.name : tr("No border")}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-[#22c55e]"><Check className="size-4" />{tr("Equipped")}</p>
              </div>
              {eq && <button onClick={() => equip(null)} disabled={!!busy} className="h-9 shrink-0 rounded-full border border-border px-4 text-[13px] font-bold disabled:opacity-50">{tr("Remove")}</button>}
            </div>

            {/* Onglets */}
            <div className="mt-5 flex border-b border-border">
              {(["all", "unlocked", "locked"] as const).map((k) => (
                <button key={k} onClick={() => setTab(k)} className={`flex-1 pb-3 text-[14px] font-bold ${tab === k ? "border-b-2 border-foreground text-foreground" : "text-muted-foreground"}`}>
                  {tr(k === "all" ? "All" : k === "unlocked" ? "Unlocked" : "Locked")} {count[k]}
                </button>
              ))}
            </div>

            {TIERS.map((tier) => {
              const items = list.filter((b) => b.tier === tier);
              if (!items.length) return null;
              return (
                <section key={tier} className="mt-5">
                  <p className="mb-3 flex items-center gap-2 text-[14px] font-bold" style={{ color: TIER_COLOR[tier] }}><span className="size-2 rounded-full" style={{ background: TIER_COLOR[tier] }} />{tr(TIER_NAME[tier])}</p>
                  <div className="grid grid-cols-3 gap-x-3 gap-y-5">
                    {items.map((b) => {
                      const open = unlocked.has(b.id), on = d.equipped === b.id;
                      const pct = Math.min(100, (d.stats[b.metric] / b.need) * 100);
                      return (
                        <button key={b.id} onClick={() => (open ? equip(on ? null : b.id) : toast(reqText(b, tr(b.req))))} className="flex min-w-0 flex-col items-center text-center">
                          <span className={`relative flex size-[84px] items-center justify-center rounded-[20px] ${on ? "bg-muted ring-2 ring-foreground" : "bg-muted/50"}`}>
                            <TradeBorderWrap id={b.id} size={52} locked={!open}><Face avatar={avatar} size={52} /></TradeBorderWrap>
                            {!open && <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-background/80"><Lock className="size-3.5 text-muted-foreground" /></span>}
                            {busy === b.id && <span className="absolute inset-0 flex items-center justify-center rounded-[20px] bg-black/40"><Mirage className="size-4 text-white" /></span>}
                          </span>
                          <span className="mt-2 w-full truncate text-[13px] font-bold">{b.name}</span>
                          <span className="w-full truncate text-[11px] text-muted-foreground">{reqText(b, tr(b.req))}</span>
                          {!open && <span className="mt-1.5 h-1 w-14 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: TIER_COLOR[tier] }} /></span>}
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
