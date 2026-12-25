/**
 * Frais créateur réclamés : montant relu sur la blockchain, jamais celui envoyé par le navigateur.
 *  - Solana : événement EvtClaimCreatorTradingFee émis par le programme Meteora DBC lui-même, pour le pool de ce token.
 *    (On ne regarde pas les variations de solde : une vente ou un virement glissé dans la même transaction les gonflerait.)
 *  - Arc : événement FeesClaimed de la courbe, si la courbe a bien été créée par l'usine d'OM.
 */
import { createPublicClient, decodeEventLog, http, parseAbi } from "viem";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { arc } from "@/lib/arc-chain";
import { ARC_FACTORY_V2_ADDRESS } from "@/lib/arc-launchpad";
import { pairQuoteByMint } from "@/lib/solana/quotes";
import { solanaConnection } from "@/lib/solana/rpc";

const DBC = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";
const EVENT_CPI = Buffer.from([228, 69, 165, 46, 81, 203, 154, 29]);
const CLAIM_EVENT = Buffer.from([154, 228, 215, 202, 133, 155, 214, 138]);
const CURVE = parseAbi(["event FeesClaimed(address indexed to, uint256 amount)", "function isCurve(address) view returns (bool)"]);

export type ClaimToken = { chain: string | null; pool_address: string | null; arc_launch_id: string | null; quote_asset: string | null; creator_wallet: string | null };
/** usd : montant prouvé (0 : rien de prouvé, définitif) ; null : à refaire plus tard (réseau, transaction pas encore visible). */
export type Proof = { usd: number; at: string | null; note: string } | null;

/** Somme des frais (monnaie du pool, unités brutes) des événements de réclamation de ce pool dans une transaction. */
export function claimedQuote(inner: { program: string; data: Uint8Array }[], pool: string): bigint {
  let sum = 0n;
  for (const ix of inner) {
    const d = Buffer.from(ix.data);
    if (ix.program !== DBC || d.length < 64 || !d.subarray(0, 8).equals(EVENT_CPI) || !d.subarray(8, 16).equals(CLAIM_EVENT)) continue;
    if (new PublicKey(d.subarray(16, 48)).toBase58() !== pool) continue;
    sum += d.readBigUInt64LE(56);
  }
  return sum;
}

/** Prix en $ à la date de la transaction (prix du jour si elle a moins d'une heure). null : prix indisponible. */
async function priceAt(symbol: string, at: number): Promise<number | null> {
  const day = Date.now() - at > 3_600_000 ? `?date=${new Date(at).toISOString().slice(0, 10)}` : "";
  const r = await fetch(`https://api.coinbase.com/v2/prices/${symbol}-USD/spot${day}`, { signal: AbortSignal.timeout(5000), cache: "no-store" }).catch(() => null);
  const v = r?.ok ? Number(((await r.json().catch(() => ({}))) as { data?: { amount?: string } }).data?.amount) : 0;
  return v > 0 ? v : null;
}

async function solanaProof(sig: string, wallet: string, t: ClaimToken): Promise<Proof> {
  if (!t.pool_address) return null;
  const tx = await solanaConnection().getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (!tx) return null;
  const at = tx.blockTime ? tx.blockTime * 1000 : null, iso = at ? new Date(at).toISOString() : null;
  if (tx.meta?.err) return { usd: 0, at: iso, note: "transaction failed" };
  if (!at || !tx.meta) return null;
  const msg = tx.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses ?? undefined });
  const signers = Array.from({ length: msg.header.numRequiredSignatures }, (_, i) => keys.get(i)?.toBase58());
  if (!signers.includes(wallet)) return { usd: 0, at: iso, note: "not signed by this wallet" };
  const inner = (tx.meta.innerInstructions ?? []).flatMap((g) => g.instructions).map((ix) => ({ program: keys.get(ix.programIdIndex)?.toBase58() ?? "", data: bs58.decode(ix.data) }));
  const raw = claimedQuote(inner, t.pool_address);
  if (raw === 0n) return { usd: 0, at: iso, note: "no creator fee claim for this token" };
  const pq = pairQuoteByMint(t.quote_asset);
  // Monnaies sans prix public sûr (CLT, actions) : pas comptées, un prix faible en liquidité se manipule
  const coin = !t.quote_asset ? { sym: "SOL", dec: 9 } : pq && pq.key !== "clt" ? { sym: pq.symbol, dec: pq.decimals } : null;
  if (!coin) return { usd: 0, at: iso, note: "pair without a public price" };
  const px = await priceAt(coin.sym, at);
  return px === null ? null : { usd: (Number(raw) / 10 ** coin.dec) * px, at: iso, note: "ok" };
}

async function arcProof(hash: string, wallet: string, t: ClaimToken): Promise<Proof> {
  const curve = t.arc_launch_id as `0x${string}` | null;
  if (!curve) return null;
  const pc = createPublicClient({ chain: arc, transport: http("https://rpc.mainnet.arc.io", { timeout: 10_000 }) });
  const rc = await pc.getTransactionReceipt({ hash: hash as `0x${string}` }).catch((e: Error) => { if (/not (be )?found/i.test(e.message)) return null; throw e; });
  if (!rc) return null;
  const at = new Date(Number((await pc.getBlock({ blockNumber: rc.blockNumber })).timestamp) * 1000).toISOString();
  if (rc.status !== "success") return { usd: 0, at, note: "transaction failed" };
  if (rc.from.toLowerCase() !== wallet.toLowerCase()) return { usd: 0, at, note: "not signed by this wallet" };
  if (!(await pc.readContract({ address: ARC_FACTORY_V2_ADDRESS, abi: CURVE, functionName: "isCurve", args: [curve] }))) return { usd: 0, at, note: "not an OM curve" };
  let raw = 0n;
  for (const l of rc.logs) {
    if (l.address.toLowerCase() !== curve.toLowerCase()) continue;
    try { const e = decodeEventLog({ abi: CURVE, data: l.data, topics: l.topics }); if (e.eventName === "FeesClaimed") raw += e.args.amount; } catch { /* autre événement */ }
  }
  return raw === 0n ? { usd: 0, at, note: "no creator fee claim for this token" } : { usd: Number(raw) / 1e18, at, note: "ok" };
}

export async function proveClaim(sig: string, wallet: string, t: ClaimToken): Promise<Proof> {
  try {
    const mine = (t.creator_wallet ?? "").toLowerCase() === wallet.toLowerCase();
    if (!mine) return { usd: 0, at: null, note: "not the creator" };
    if (/^0x[0-9a-fA-F]{64}$/.test(sig)) return await arcProof(sig, wallet, t);
    if (/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(sig)) return await solanaProof(sig, wallet, t);
    return { usd: 0, at: null, note: "invalid signature" };
  } catch (e) { console.error("[claim-proof]", (e as Error).message); return null; }
}
