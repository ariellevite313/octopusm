"use client";
/**
 * Pont du wallet des connexions X, GitHub et Twitch (wallet Solana créé par Privy).
 * Monté dans toute l'app quand le wallet connecté est de type « privy » : il expose window.__omPrivy avec la même
 * interface que Phantom (connect, signMessage, signTransaction, signAndSendTransaction). Ainsi ce wallet trade,
 * achète, vend et lance des tokens comme les autres. Privy montre sa propre fenêtre de confirmation à chaque signature.
 */
import { useEffect, useRef } from "react";
import { PrivyProvider, usePrivy, useLogin } from "@privy-io/react-auth";
import { useSignMessage, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { useWallets as useEvmWallets } from "@privy-io/react-auth";
import type { SolanaProvider } from "@/lib/wallet/adapters";
import { arbitrum, avalanche, base, bsc, ink, mainnet, polygon } from "viem/chains";
import { defineChain } from "viem";
import { arc } from "@/lib/arc-chain";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";

/** Réseaux EVM du wallet OM (envoi de fonds) : ceux qu'OM gère */
const hyperEvm = defineChain({ id: 999, name: "HyperEVM", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.hyperliquid.xyz/evm"] } }, blockExplorers: { default: { name: "HyperEVMScan", url: "https://hyperevmscan.io" } } });
const RAW_EVM_NETS = [arc, mainnet, base, bsc, polygon, arbitrum, avalanche, ink, hyperEvm];
/** Dans le navigateur, chaque réseau passe par le relais du site (les RPC publics refusent les navigateurs). */
const EVM_NETS = RAW_EVM_NETS.map((c) => (typeof window === "undefined" ? c : defineChain({ ...c, rpcUrls: { ...c.rpcUrls, default: { http: [`${window.location.origin}/api/evm-rpc/${c.id}`] } } })));
import { useAuth } from "@/providers/auth-provider";

type W = Window & { __omPrivy?: SolanaProvider; __omPrivyEvm?: string; __omPrivyEvmProvider?: unknown };
const RPC = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

/** Octets d'une transaction web3.js (legacy ou versionnée), sans exiger toutes les signatures. */
function toBytes(tx: unknown): Uint8Array {
  const t = tx as { serialize: (o?: object) => Uint8Array; version?: unknown };
  return "version" in (tx as object) ? t.serialize() : t.serialize({ requireAllSignatures: false, verifySignatures: false });
}
async function fromBytes<T>(original: T, bytes: Uint8Array): Promise<T> {
  const web3 = await import("@solana/web3.js");
  return ("version" in (original as object) ? web3.VersionedTransaction.deserialize(bytes) : web3.Transaction.from(bytes)) as unknown as T;
}

function Bridge() {
  const { ready, authenticated, logout } = usePrivy();
  const { login } = useLogin();
  const { wallets, ready: walletsReady } = useWallets();
  const { signTransaction } = useSignTransaction();
  const { signMessage } = useSignMessage();
  const { walletAddress } = useAuth();
  // Adresse EVM du wallet OM (créée en même temps que la Solana) : affichée dans le wallet pour recevoir sur les réseaux EVM
  const { wallets: evmWallets } = useEvmWallets();
  const evmWallet = evmWallets.find((x) => x.walletClientType === "privy");
  const evm = evmWallet?.address;
  useEffect(() => {
    if (!evm || !evmWallet) return;
    (window as W).__omPrivyEvm = evm;
    // Fournisseur EIP-1193 du wallet EVM d'OM : sert à envoyer des fonds vers un autre wallet
    void evmWallet.getEthereumProvider().then((p) => { (window as W).__omPrivyEvmProvider = p; }).catch(() => {});
    window.dispatchEvent(new Event("om-evm-address"));
    return () => { delete (window as W).__omPrivyEvm; delete (window as W).__omPrivyEvmProvider; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evm]);
  // Le wallet de la session OM (et jamais un autre wallet que Privy aurait détecté)
  const pick = (ws: typeof wallets) => ws.find((x) => x.address === walletAddress) ?? ws.find((x) => /privy/i.test(x.standardWallet?.name ?? ""));
  // Les fonctions de Privy changent à chaque rendu : on garde les dernières pour le fournisseur stable
  const live = useRef({ ready, authenticated, wallets, walletsReady, signTransaction, signMessage, login, logout, pick });
  live.current = { ready, authenticated, wallets, walletsReady, signTransaction, signMessage, login, logout, pick };

  useEffect(() => {
    // Attend que Privy et le wallet soient prêts (10 s au plus)
    const wallet = async () => {
      for (let i = 0; i < 100; i++) {
        const c = live.current;
        const w = c.pick(c.wallets);
        if (c.ready && c.walletsReady && w) return w;
        if (c.ready && !c.authenticated && i === 10) c.login();
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error("Your OM wallet is not ready. Sign in again with X, GitHub or Twitch.");
    };
    const provider: SolanaProvider = {
      get isConnected() { return live.current.authenticated; },
      get publicKey() { const a = live.current.pick(live.current.wallets)?.address; return a ? { toString: () => a } : undefined; },
      connect: async () => { const w = await wallet(); return { publicKey: { toString: () => w.address } }; },
      disconnect: async () => { await live.current.logout().catch(() => {}); },
      signMessage: async (message: Uint8Array) => {
        const w = await wallet();
        const out = await live.current.signMessage({ message, wallet: w });
        return { signature: out.signature };
      },
      signTransaction: async <T,>(tx: T) => {
        const w = await wallet();
        const out = await live.current.signTransaction({ transaction: toBytes(tx), wallet: w, chain: "solana:mainnet" });
        return fromBytes(tx, out.signedTransaction);
      },
      signAndSendTransaction: async <T,>(tx: T, options?: { skipPreflight?: boolean; maxRetries?: number }) => {
        const w = await wallet();
        const out = await live.current.signTransaction({ transaction: toBytes(tx), wallet: w, chain: "solana:mainnet" });
        const { Connection } = await import("@solana/web3.js");
        const signature = await new Connection(typeof window !== "undefined" ? `${window.location.origin}/api/solana/rpc` : RPC, "confirmed").sendRawTransaction(out.signedTransaction, { skipPreflight: options?.skipPreflight ?? false, maxRetries: options?.maxRetries ?? 3 });
        return { signature };
      },
    };
    (window as W).__omPrivy = provider;
    return () => { if ((window as W).__omPrivy === provider) delete (window as W).__omPrivy; };
  }, []);
  return null;
}

/** Privy exige un RPC par chaîne pour signer : le relais du site (le RPC public refuse les navigateurs). */
const SOL_RPCS = {
  "solana:mainnet": {
    rpc: createSolanaRpc(typeof window !== "undefined" ? `${window.location.origin}/api/solana/rpc` : RPC),
    rpcSubscriptions: createSolanaRpcSubscriptions("wss://api.mainnet-beta.solana.com"),
    blockExplorerUrl: "https://solscan.io",
  },
};

export default function PrivyWalletBridge() {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  if (!appId) return null;
  return (
    <PrivyProvider appId={appId} config={{
      loginMethods: ["twitter", "github", "twitch"],
      appearance: { theme: "dark" },
      embeddedWallets: { ethereum: { createOnLogin: "all-users" }, solana: { createOnLogin: "all-users" } },
      solana: { rpcs: SOL_RPCS },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supportedChains: EVM_NETS as any,
    }}>
      <Bridge />
    </PrivyProvider>
  );
}
