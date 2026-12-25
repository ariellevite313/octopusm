/**
 * Avant toute transaction EVM : le wallet (MetaMask, Phantom, Rabby, WalletConnect…) doit être sur le bon réseau ET sur le bon compte.
 * On relit toujours le réseau après le changement : certains wallets répondent « ok » sans avoir changé, et la transaction partirait ailleurs.
 */
export type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown>; isPhantom?: boolean };
export type EvmNet = { id: number; name: string; native: string; rpc: string; explorer: string };

/** Réseaux EVM que Phantom gère (mêmes que dans l'adresse EVM du profil). Les autres demandent MetaMask, Rabby ou WalletConnect. */
const PHANTOM_IDS = new Set([1, 8453, 137, 56, 5042, 999, 4663]);
export const phantomSupports = (id: number) => PHANTOM_IDS.has(id);

type Err = { code?: number; message?: string; data?: { originalError?: { code?: number } } };
const refused = (e: unknown) => (e as Err)?.code === 4001 || /user (rejected|denied|cancel)|rejected the request/i.test((e as Err)?.message ?? "");
/** Réseau inconnu du wallet : 4902, parfois rangé dans data (MetaMask mobile), -32603, ou seulement dit dans le message */
const unknownNet = (e: unknown) => {
  const x = e as Err;
  return x?.code === 4902 || x?.data?.originalError?.code === 4902 || x?.code === -32603 || /unrecognized chain|unknown chain|not been added|unsupported chain|try adding the chain/i.test(x?.message ?? "");
};
const chainOf = async (eth: Eth) => {
  const v = await eth.request({ method: "eth_chainId" });
  return typeof v === "number" ? v : Number(v);
};
/** Message traduisible avec ses valeurs */
export class WalletError extends Error { constructor(msg: string, public vars: Record<string, string> = {}) { super(msg); } }

export async function ensureNetwork(eth: Eth, net: EvmNet, wait = 300): Promise<void> {
  if ((await chainOf(eth).catch(() => 0)) === net.id) return;
  const unsupported = () => new WalletError("Phantom does not support {chain}. Use MetaMask, Rabby or another EVM wallet.", { chain: net.name });
  if (eth.isPhantom && !phantomSupports(net.id)) throw unsupported();
  const chainId = `0x${net.id.toString(16)}`;
  const change = () => eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  try { await change(); }
  catch (e) {
    if (refused(e) || !unknownNet(e)) throw e;
    await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId, chainName: net.name, nativeCurrency: { name: net.native, symbol: net.native, decimals: 18 }, rpcUrls: [net.rpc], blockExplorerUrls: [net.explorer] }] });
    // Ajouter un réseau ne le sélectionne pas toujours
    if ((await chainOf(eth).catch(() => 0)) !== net.id) await change();
  }
  for (let i = 0; i < 10; i++) {
    if ((await chainOf(eth).catch(() => 0)) === net.id) return;
    await new Promise((r) => setTimeout(r, wait));
  }
  throw new WalletError("Your wallet is not on {chain}. Switch network in your wallet, then try again.", { chain: net.name });
}

/** Le compte affiché sur OM doit être ouvert dans le wallet (sinon il refuse, ou signe avec un autre compte). */
export async function ensureAccount(eth: Eth, address: string): Promise<void> {
  const has = (l: unknown) => Array.isArray(l) && l.some((x) => typeof x === "string" && x.toLowerCase() === address.toLowerCase());
  if (has(await eth.request({ method: "eth_accounts" }).catch(() => []))) return;
  if (has(await eth.request({ method: "eth_requestAccounts" }))) return;
  throw new WalletError("Select the account {address} in your wallet, then try again.", { address: `${address.slice(0, 6)}…${address.slice(-4)}` });
}
