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

// Le type de wallet de la session peut se perdre : on essaie alors les wallets Solana injectés,
// mais seulement celui dont le compte est exactement le wallet connecté sur OM
async function findProvider(walletType: string, from: string) {
  const types = [walletType, "phantom", "solflare", "backpack", "trustwallet"] as WalletType[];
  for (const t of [...new Set(types)]) {
    const p = getProviderByType(t);
    if (!p) continue;
    if (t === "privy") { const k = p.publicKey?.toString(); if (!k || k === from) return p; continue; }
    if (p.publicKey?.toString() !== from) { try { await p.connect({ onlyIfTrusted: true }); } catch { /* pas encore autorisé */ } }
    if (p.publicKey?.toString() === from) return p;
  }
  return null;
}

/** « 1,5 » → unités entières du token, sans erreur d'arrondi (jamais via des nombres à virgule). */
export function toRawAmount(v: string | number, decimals: number): bigint {
  const m = String(v).trim().replace(",", ".").match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) throw new Error("Invalid amount");
  const frac = (m[2] ?? "").replace(/0+$/, "");
  if (frac.length > decimals) throw new Error("Invalid amount");
  const raw = BigInt(m[1] + frac.padEnd(decimals, "0"));
  if (raw <= 0n) throw new Error("Invalid amount");
  return raw;
}

export async function sendSplToken({ walletType, from, to, mint, amount }: { walletType: string; from: string; to: string; mint: string; amount: string | number }): Promise<string> {
  const provider = await findProvider(walletType, from);
  if (!provider) throw new Error("Wallet not found. Please disconnect and reconnect your wallet, then try again.");
  const web3 = await import("@solana/web3.js");
  const spl = await import("@solana/spl-token");
  const conn = new web3.Connection(rpcUrl(), "confirmed");
  const me = new web3.PublicKey(from), dest = new web3.PublicKey(to), m = new web3.PublicKey(mint);
  // Destinataire : une vraie adresse de wallet (pas un programme, pas le token lui-même, pas soi-même)
  if (!web3.PublicKey.isOnCurve(dest.toBytes()) || dest.equals(m) || dest.equals(me)) throw new Error("Invalid recipient");
  const acc = await conn.getAccountInfo(m);
  if (!acc) throw new Error("Unknown token");
  const program = acc.owner, decimals = acc.data[44];
  if (!program.equals(spl.TOKEN_PROGRAM_ID) && !program.equals(spl.TOKEN_2022_PROGRAM_ID)) throw new Error("Unknown token");
  const raw = toRawAmount(amount, decimals);
  const src = spl.getAssociatedTokenAddressSync(m, me, false, program);
  const ata = spl.getAssociatedTokenAddressSync(m, dest, false, program);
  const tx = new web3.Transaction();
  // Petits frais de priorité : la transaction passe aussi quand le réseau est chargé
  tx.add(web3.ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }));
  tx.add(web3.ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }));
  tx.add(spl.createAssociatedTokenAccountIdempotentInstruction(me, ata, dest, m, program));
  tx.add(spl.createTransferCheckedInstruction(src, m, ata, me, raw, decimals, [], program));
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.feePayer = me; tx.recentBlockhash = blockhash; tx.lastValidBlockHeight = lastValidBlockHeight;
  let sig: string;
  if (provider.signAndSendTransaction) sig = (await provider.signAndSendTransaction(tx, { skipPreflight: false, maxRetries: 3 })).signature;
  else if (provider.signTransaction) sig = await conn.sendRawTransaction((await provider.signTransaction(tx) as { serialize(): Uint8Array }).serialize());
  else throw new Error("Wallet does not support signing");
  // Confirmation par lecture du statut (le proxy n'a pas de websocket) ; un échec on-chain remonte comme une erreur
  for (let i = 0; i < 40; i++) {
    const st = (await conn.getSignatureStatuses([sig]).catch(() => null))?.value[0];
    if (st?.err) throw new Error("Transaction failed on-chain");
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new PendingTipError(sig);
}

/** Envoyée mais pas encore confirmée après ~60 s : la signature est gardée pour réessayer l'enregistrement. */
export class PendingTipError extends Error {
  constructor(public sig: string) { super("Not confirmed yet"); }
}
