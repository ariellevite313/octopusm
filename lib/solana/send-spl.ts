/**
 * Envoi d'un token SPL depuis le wallet connecté (navigateur) : crée le compte du destinataire si besoin,
 * puis transfère. Signé par le wallet de la personne, OM ne touche jamais aux fonds. Renvoie la signature.
 */
import { getProviderByType, type WalletType } from "@/lib/wallet/adapters";

// Passe par le proxy du site : le RPC public refuse souvent les appels du navigateur (403, CORS)
function rpcUrl() {
  if (typeof window !== "undefined") return `${window.location.origin}/api/solana/rpc`;
  return process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
}

// Le type de wallet de la session peut se perdre : on essaie alors les wallets Solana injectés
function findProvider(walletType: string) {
  const first = getProviderByType(walletType as WalletType);
  if (first) return first;
  for (const t of ["phantom", "solflare", "backpack", "trustwallet"] as WalletType[]) {
    const p = getProviderByType(t);
    if (p) return p;
  }
  return null;
}

export async function sendSplToken({ walletType, from, to, mint, amount }: { walletType: string; from: string; to: string; mint: string; amount: number }): Promise<string> {
  const provider = findProvider(walletType);
  if (!provider) throw new Error("Wallet not found. Please disconnect and reconnect your wallet, then try again.");
  const web3 = await import("@solana/web3.js");
  const spl = await import("@solana/spl-token");
  const conn = new web3.Connection(rpcUrl(), "confirmed");
  const me = new web3.PublicKey(from), dest = new web3.PublicKey(to), m = new web3.PublicKey(mint);
  const acc = await conn.getAccountInfo(m);
  if (!acc) throw new Error("Unknown token");
  const program = acc.owner, decimals = acc.data[44];
  const src = spl.getAssociatedTokenAddressSync(m, me, true, program);
  const ata = spl.getAssociatedTokenAddressSync(m, dest, true, program);
  const tx = new web3.Transaction();
  tx.add(spl.createAssociatedTokenAccountIdempotentInstruction(me, ata, dest, m, program));
  const raw = BigInt(Math.floor(amount * 10 ** Math.min(decimals, 9))) * 10n ** BigInt(Math.max(0, decimals - 9));
  tx.add(spl.createTransferCheckedInstruction(src, m, ata, me, raw, decimals, [], program));
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.feePayer = me; tx.recentBlockhash = blockhash; tx.lastValidBlockHeight = lastValidBlockHeight;
  let sig: string;
  if (provider.signAndSendTransaction) sig = (await provider.signAndSendTransaction(tx, { skipPreflight: false, maxRetries: 3 })).signature;
  else if (provider.signTransaction) sig = await conn.sendRawTransaction((await provider.signTransaction(tx) as { serialize(): Uint8Array }).serialize());
  else throw new Error("Wallet does not support signing");
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed").catch(() => {});
  return sig;
}
