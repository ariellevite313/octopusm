"use client";
/**
 * Achat / vente d'un token sur Arc : choisit le circuit (voir lib/swap/arc-om.ts).
 * 0x avec le frais OM pour un token lancé ailleurs ; le routeur d'OM pour un token d'OM, ou si 0x n'a pas de route.
 */
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { ArcTradeBox } from "@/components/swap/arc-trade-box";
import { EvmSwapBox } from "@/components/swap/evm-swap-box";

export function ArcBox({ token, symbol, refPost }: { token: string; symbol: string; refPost?: string }) {
  const { tr } = useT();
  const [way, setWay] = useState<{ token: string; via: "0x" | "om" | "router" } | null>(null);
  useEffect(() => {
    let off = false;
    const set = (via: "0x" | "om" | "router") => { if (!off) setWay({ token, via }); };
    (async () => {
      try {
        const j = (await (await fetch(`/api/swap/evm/token?chain=arc&token=${token}`)).json()) as { om?: boolean | null };
        if (j.om === true) return set("om");
        if (j.om !== false) return set("router");
        // 0x sait-il échanger ce token ? (prix pour 1 USDC, rien n'est signé)
        const r = await fetch("/api/swap/evm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chain: "arc", side: "buy", token, amount: "1000000000000000000", slippageBps: 100, mode: "price" }) });
        set(r.ok ? "0x" : "router");
      } catch { set("router"); }
    })();
    return () => { off = true; };
  }, [token]);
  if (!way || way.token !== token) return <div className="h-[380px] animate-pulse rounded-3xl bg-card ring-1 ring-border" />;
  const note = !refPost || way.via === "router" ? null : way.via === "0x" ? tr("Includes a 0.3% OM fee, part of it goes to the holder who posted this bag.") : tr("Includes a 0.5% OM fee, part of it goes to the holder who posted this bag.");
  return (
    <div>
      {note && <p className="mb-3 text-xs text-muted-foreground">{note}</p>}
      {way.via === "0x" ? <EvmSwapBox chain="arc" token={token} refPost={refPost} /> : <ArcTradeBox token={token} symbol={symbol} refPost={refPost} />}
    </div>
  );
}
