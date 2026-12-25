"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Adresse EVM de la personne et les réseaux où elle marche (Arc, HyperEVM, Base, BNB, Ethereum, Polygon, Robinhood…).
 *  - session EVM (MetaMask, Phantom EVM, Brume) : c'est l'adresse de la session ;
 *  - wallet OM des connexions X / GitHub / Twitch : son adresse EVM, créée en même temps ;
 *  - session Solana avec Phantom : l'adresse EVM du même Phantom (demandée une fois) ;
 *  - sinon : le wallet EVM lié pour trader (MetaMask, WalletConnect), ou un bouton pour en lier un.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { prefersPhantomEvm, type EvmProvider } from "@/lib/wallet/evm-provider";

type Source = "session" | "om" | "phantom" | "linked";
type Net = { name: string; logo: string; phantom: boolean };
// Réseaux EVM qu'OM gère ; « phantom » = aussi gérés par Phantom
const NETS: Net[] = [
  { name: "Arc", logo: "/chains/arc.png", phantom: true },
  { name: "HyperEVM", logo: "/chains/hyperliquid.png", phantom: true },
  { name: "Base", logo: "/chains/base.png", phantom: true },
  { name: "BNB Chain", logo: "/chains/bnb.png", phantom: true },
  { name: "Ethereum", logo: "/chains/ethereum.png", phantom: true },
  { name: "Polygon", logo: "/chains/polygon.png", phantom: true },
  { name: "Robinhood", logo: "/chains/robinhood.png", phantom: true },
  { name: "Arbitrum", logo: "/chains/arbitrum.png", phantom: false },
  { name: "Avalanche", logo: "/chains/avalanche.png", phantom: false },
  { name: "Ink", logo: "/chains/ink.png", phantom: false },
];
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const phantomEth = () => (typeof window === "undefined" ? null : (window as unknown as { phantom?: { ethereum?: EvmProvider } }).phantom?.ethereum ?? null);

export function useEvmAddress() {
  const { walletAddress, walletType } = useAuth();
  const [addr, setAddr] = useState<{ address: string; source: Source } | null>(null);
  const find = useCallback(async () => {
    if (!walletAddress) { setAddr(null); return; }
    if (walletAddress.startsWith("0x")) { setAddr({ address: walletAddress, source: prefersPhantomEvm() ? "phantom" : "session" }); return; }
    const om = (window as unknown as { __omPrivyEvm?: string }).__omPrivyEvm;
    if (walletType === "privy" && om) { setAddr({ address: om, source: "om" }); return; }
    if (walletType === "phantom") {
      // Sans fenêtre : seulement si Phantom a déjà donné son adresse EVM à OM
      const accs = (await phantomEth()?.request({ method: "eth_accounts" }).catch(() => [])) as string[] | undefined;
      if (accs?.[0]) { setAddr({ address: accs[0], source: "phantom" }); return; }
    }
    const { restoreEvmTrader } = await import("@/lib/wallet/evm-trading");
    const t = await restoreEvmTrader().catch(() => null);
    setAddr(t ? { address: t.address, source: "linked" } : null);
  }, [walletAddress, walletType]);
  useEffect(() => {
    void find();
    window.addEventListener("om-evm-address", find);
    return () => window.removeEventListener("om-evm-address", find);
  }, [find]);

  /** Demande l'adresse EVM (Phantom de la session, sinon un wallet EVM à lier). */
  const ask = useCallback(async () => {
    try {
      if (walletType === "phantom" && phantomEth()) {
        const [a] = (await phantomEth()!.request({ method: "eth_requestAccounts" })) as string[];
        if (a) { setAddr({ address: a, source: "phantom" }); return; }
      }
      const { connectEvmTrader } = await import("@/lib/wallet/evm-trading");
      const t = await connectEvmTrader();
      setAddr({ address: t.address, source: "linked" });
    } catch (e) { if (!/reject|cancel|denied|4001/i.test(String((e as Error)?.message ?? e))) toast.error((e as Error).message); }
  }, [walletType]);
  return { addr, ask };
}

/** Bloc « Adresse EVM » : l'adresse, copier, et les réseaux compatibles. */
export function EvmAddress({ compact = false }: { compact?: boolean }) {
  const { tr } = useT();
  const { addr, ask } = useEvmAddress();
  const [done, setDone] = useState(false);
  const copy = () => addr && navigator.clipboard.writeText(addr.address).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); });
  const nets = NETS.filter((n) => addr?.source !== "phantom" || n.phantom);
  if (!addr) {
    return (
      <button onClick={ask} className="flex h-11 w-full items-center justify-center rounded-full border border-border text-[14px] font-bold">
        {tr("Show my EVM address")}
      </button>
    );
  }
  return (
    <div className={compact ? "" : "rounded-2xl border border-border p-4"}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-muted-foreground">{tr("EVM address")}</p>
        <button onClick={copy} className="num flex items-center gap-1.5 text-[14px] font-semibold">{short(addr.address)}{done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}</button>
      </div>
      <p className="mt-2 text-[12px] text-muted-foreground">{tr("Same address on these networks:")}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {nets.map((n) => (
          <span key={n.name} className="flex h-7 items-center gap-1.5 rounded-full bg-muted pl-1 pr-2.5 text-[12px] font-semibold">
            <img src={n.logo} alt="" className="size-5 rounded-full object-cover" />{n.name}
          </span>
        ))}
      </div>
    </div>
  );
}
