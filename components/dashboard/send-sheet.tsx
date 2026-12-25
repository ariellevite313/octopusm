"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Envoyer des fonds vers un autre wallet, depuis le wallet connecté à OM.
 *  - Solana (tous les wallets Solana, dont le wallet OM des connexions X / GitHub / Twitch) : SOL ou n'importe quel token détenu ;
 *  - EVM, pour le wallet OM des connexions X / GitHub / Twitch : la monnaie du réseau choisi (USDC sur Arc, ETH, BNB, POL, HYPE…).
 * La transaction est construite ici et signée par le wallet de la personne : OM ne touche jamais aux fonds.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { Segmented } from "@/components/motion/moments";
import { getProviderByType } from "@/lib/wallet/adapters";
import type { EvmProvider } from "@/lib/wallet/evm-provider";
import { Avatar, RecipientStep, rememberRecipient, short, type Recipient } from "@/components/dashboard/send-recipient";

/** Destinataire choisi, en haut de l'étape montant (comme Phantom) : touché, on revient au choix. */
function ToChip({ r, onChange }: { r: Recipient; onChange: () => void }) {
  const { tr } = useT();
  return (
    <button onClick={onChange} className="flex w-full items-center gap-3 rounded-2xl border border-border p-3 text-left active:bg-muted">
      <span className="text-[13px] font-semibold text-muted-foreground">{tr("Send to")}</span>
      <Avatar r={r} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold">{r.name || short(r.address)}</span>
        {r.name && <span className="num block text-[12px] text-muted-foreground">{short(r.address)}</span>}
      </span>
      <span className="text-[13px] font-bold">{tr("Change")}</span>
    </button>
  );
}

type Bag = { chain: string; id: string; symbol: string; logo: string | null; amount: number };
const SOL_RESERVE = 0.003; // frais réseau et loyers gardés quand on envoie tout son SOL
const RPC = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const isSolAddr = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const isEvmAddr = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);

// Réseaux EVM du wallet OM (monnaie native, 18 décimales partout ; sur Arc la monnaie native est l'USDC)
const EVM_NETS = [
  { id: 5042, name: "Arc", coin: "USDC", logo: "/chains/arc.png", rpc: "https://rpc.mainnet.arc.io" },
  { id: 8453, name: "Base", coin: "ETH", logo: "/chains/base.png", rpc: "https://mainnet.base.org" },
  { id: 56, name: "BNB Chain", coin: "BNB", logo: "/chains/bnb.png", rpc: "https://bsc-dataseed.binance.org" },
  { id: 999, name: "HyperEVM", coin: "HYPE", logo: "/chains/hyperliquid.png", rpc: "https://rpc.hyperliquid.xyz/evm" },
  { id: 1, name: "Ethereum", coin: "ETH", logo: "/chains/ethereum.png", rpc: "https://ethereum-rpc.publicnode.com" },
  { id: 137, name: "Polygon", coin: "POL", logo: "/chains/polygon.png", rpc: "https://polygon-bor-rpc.publicnode.com" },
  { id: 42161, name: "Arbitrum", coin: "ETH", logo: "/chains/arbitrum.png", rpc: "https://arb1.arbitrum.io/rpc" },
  { id: 43114, name: "Avalanche", coin: "AVAX", logo: "/chains/avalanche.png", rpc: "https://api.avax.network/ext/bc/C/rpc" },
  { id: 57073, name: "Ink", coin: "ETH", logo: "/chains/ink.png", rpc: "https://rpc-gel.inkonchain.com" },
];

async function rpcBalance(rpc: string, addr: string, id?: number): Promise<bigint> {
  const r = await fetch(id ? `/api/evm-rpc/${id}` : rpc, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [addr, "latest"] }) });
  const j = (await r.json()) as { result?: string };
  return BigInt(j.result ?? "0x0");
}
const toWei = (v: string) => { const [i, f = ""] = v.split("."); return BigInt(i || "0") * 10n ** 18n + BigInt((f + "0".repeat(18)).slice(0, 18) || "0"); };
const fromWei = (w: bigint) => Number(w) / 1e18;

export function SendSheetBody({ onDone }: { onDone: () => void }) {
  const { tr } = useT();
  const { walletAddress, walletType } = useAuth();
  const omEvm = typeof window !== "undefined" ? (window as unknown as { __omPrivyEvm?: string }).__omPrivyEvm : undefined;
  const canEvm = walletType === "privy" && !!omEvm;
  const [side, setSide] = useState<"solana" | "evm">("solana");
  return (
    <div>
      {canEvm && <Segmented className="mb-4" value={side} onChange={setSide} options={[{ value: "solana", label: "Solana" }, { value: "evm", label: tr("EVM networks") }]} />}
      {side === "solana" || !canEvm ? <SolanaSend wallet={walletAddress ?? ""} onDone={onDone} /> : <EvmSend from={omEvm!} onDone={onDone} />}
    </div>
  );

}

function SolanaSend({ wallet, onDone }: { wallet: string; onDone: () => void }) {
  const { tr } = useT();
  const { walletType } = useAuth();
  const [bags, setBags] = useState<Bag[] | null>(null);
  const [pick, setPick] = useState("native");
  const [rcpt, setRcpt] = useState<Recipient | null>(null);
  const to = rcpt?.address ?? "";
  const [amt, setAmt] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/bags?fresh=1").then((r) => r.json()).then((j) => setBags([...(j.main ?? j.tokens ?? []), ...(j.small ?? j.dust ?? [])].filter((b: Bag) => b.chain === "solana" && b.amount > 0))).catch(() => setBags([]));
  }, []);
  const tok = useMemo(() => bags?.find((b) => b.id === pick) ?? null, [bags, pick]);
  const max = tok ? (tok.id === "native" ? Math.max(0, tok.amount - SOL_RESERVE) : tok.amount) : 0;
  const n = Number(amt.replace(",", "."));
  const ok = isSolAddr(to.trim()) && to.trim() !== wallet && n > 0 && n <= max + 1e-12;

  async function send() {
    if (!tok) return;
    setBusy(true);
    try {
      const provider = walletType ? getProviderByType(walletType) : null;
      if (!provider) throw new Error("Wallet not found. Please disconnect and reconnect your wallet, then try again.");
      const web3 = await import("@solana/web3.js");
      // Relais du site : le RPC public refuse les appels directs du navigateur (403)
      const conn = new web3.Connection(typeof window !== "undefined" ? `${window.location.origin}/api/solana/rpc` : RPC, "confirmed");
      const me = new web3.PublicKey(wallet), dest = new web3.PublicKey(to.trim());
      const tx = new web3.Transaction();
      if (tok.id === "native") {
        tx.add(web3.SystemProgram.transfer({ fromPubkey: me, toPubkey: dest, lamports: Math.round(n * 1e9) }));
      } else {
        const spl = await import("@solana/spl-token");
        const mint = new web3.PublicKey(tok.id);
        const acc = await conn.getAccountInfo(mint);
        if (!acc) throw new Error("Unknown token");
        const program = acc.owner, decimals = acc.data[44];
        const from = spl.getAssociatedTokenAddressSync(mint, me, true, program);
        const ata = spl.getAssociatedTokenAddressSync(mint, dest, true, program);
        tx.add(spl.createAssociatedTokenAccountIdempotentInstruction(me, ata, dest, mint, program));
        const raw = BigInt(Math.floor(n * 10 ** Math.min(decimals, 9))) * 10n ** BigInt(Math.max(0, decimals - 9));
        tx.add(spl.createTransferCheckedInstruction(from, mint, ata, me, raw, decimals, [], program));
      }
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      tx.feePayer = me; tx.recentBlockhash = blockhash; tx.lastValidBlockHeight = lastValidBlockHeight;
      let sig: string;
      if (provider.signAndSendTransaction) sig = (await provider.signAndSendTransaction(tx, { skipPreflight: false, maxRetries: 3 })).signature;
      else if (provider.signTransaction) sig = await conn.sendRawTransaction((await provider.signTransaction(tx) as { serialize(): Uint8Array }).serialize());
      else throw new Error("Wallet does not support signing");
      await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed").catch(() => {});
      rememberRecipient("solana", rcpt!);
      toast.success(tr("Sent"), { action: { label: "Solscan", onClick: () => window.open(`https://solscan.io/tx/${sig}`, "_blank", "noopener") } });
      onDone();
    } catch (e) { if (!/reject|cancel|denied/i.test(String((e as Error)?.message))) toast.error(tr((e as Error).message)); }
    setBusy(false);
  }

  if (!rcpt) return <RecipientStep chain="solana" self={wallet} onPick={setRcpt} />;
  if (bags === null) return <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>;
  if (!bags.length) return <p className="py-8 text-center text-sm text-muted-foreground">{tr("Nothing to send in this wallet.")}</p>;
  return (
    <div className="space-y-3">
      <ToChip r={rcpt} onChange={() => setRcpt(null)} />
      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1">
        {bags.map((b) => (
          <button key={b.id} onClick={() => { setPick(b.id); setAmt(""); }} className={`flex h-10 shrink-0 items-center gap-2 rounded-full border pl-1.5 pr-3 text-[13px] font-bold ${pick === b.id ? "border-foreground bg-foreground text-background" : "border-border"}`}>
            {b.logo ? <img src={b.logo} alt="" className="size-7 rounded-full object-cover" /> : <span className="size-7 rounded-full bg-muted" />}{b.symbol}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder="0.00" className="num h-12 min-w-0 flex-1 rounded-2xl border border-border bg-background px-4 text-[16px] font-semibold outline-none focus:border-foreground" />
        <button onClick={() => setAmt(String(Math.floor(max * 1e6) / 1e6))} className="h-12 rounded-2xl bg-muted px-4 text-[13px] font-bold">Max</button>
      </div>
      <p className="num text-[12px] text-muted-foreground">{tr("Available")}: {max.toLocaleString("en-US", { maximumFractionDigits: 6 })} {tok?.symbol}</p>
      <button onClick={send} disabled={!ok || busy} className="h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
        {busy ? <Mirage className="mx-auto size-5" /> : tr("Send")}
      </button>
    </div>
  );
}

function EvmSend({ from, onDone }: { from: string; onDone: () => void }) {
  const { tr } = useT();
  const [net, setNet] = useState(EVM_NETS[0]);
  const [bal, setBal] = useState<bigint | null>(null);
  const [rcpt, setRcpt] = useState<Recipient | null>(null);
  const to = rcpt?.address ?? "";
  const [amt, setAmt] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setBal(null); rpcBalance(net.rpc, from, net.id).then(setBal).catch(() => setBal(0n)); }, [net, from]);
  // Réserve pour les frais du réseau (un peu plus sur Ethereum)
  const reserve = net.id === 1 ? 2n * 10n ** 15n : 3n * 10n ** 14n;
  const max = bal != null && bal > reserve ? bal - reserve : 0n;
  let wei = 0n; try { wei = amt ? toWei(amt.replace(",", ".")) : 0n; } catch { wei = 0n; }
  const ok = isEvmAddr(to) && to.toLowerCase() !== from.toLowerCase() && wei > 0n && wei <= max;

  async function send() {
    setBusy(true);
    try {
      const p = (window as unknown as { __omPrivyEvmProvider?: EvmProvider }).__omPrivyEvmProvider;
      if (!p) throw new Error("Your OM wallet is not ready. Sign in again with X, GitHub or Twitch.");
      await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: `0x${net.id.toString(16)}` }] });
      const hash = (await p.request({ method: "eth_sendTransaction", params: [{ from, to, value: `0x${wei.toString(16)}` }] })) as string;
      rememberRecipient("evm", rcpt!);
      toast.success(tr("Sent"), { description: `${hash.slice(0, 10)}…` });
      onDone();
    } catch (e) { if (!/reject|cancel|denied/i.test(String((e as Error)?.message))) toast.error(tr((e as Error).message)); }
    setBusy(false);
  }

  if (!rcpt) return <RecipientStep chain="evm" self={from} onPick={setRcpt} />;
  return (
    <div className="space-y-3">
      <ToChip r={rcpt} onChange={() => setRcpt(null)} />
      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1">
        {EVM_NETS.map((x) => (
          <button key={x.id} onClick={() => { setNet(x); setAmt(""); }} className={`flex h-10 shrink-0 items-center gap-2 rounded-full border pl-1.5 pr-3 text-[13px] font-bold ${net.id === x.id ? "border-foreground bg-foreground text-background" : "border-border"}`}>
            <img src={x.logo} alt="" className="size-7 rounded-full object-cover" />{x.name}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder={`0.00 ${net.coin}`} className="num h-12 min-w-0 flex-1 rounded-2xl border border-border bg-background px-4 text-[16px] font-semibold outline-none focus:border-foreground" />
        <button onClick={() => setAmt(String(Math.floor(fromWei(max) * 1e6) / 1e6))} className="h-12 rounded-2xl bg-muted px-4 text-[13px] font-bold">Max</button>
      </div>
      <p className="num text-[12px] text-muted-foreground">{tr("Available")}: {bal == null ? "…" : `${fromWei(max).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${net.coin}`}</p>
      <button onClick={send} disabled={!ok || busy} className="h-14 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
        {busy ? <Mirage className="mx-auto size-5" /> : tr("Send")}
      </button>
    </div>
  );
}

