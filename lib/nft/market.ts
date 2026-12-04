/**
 * Marché NFT d'OM (Solana) : le NFT reste dans le wallet du vendeur.
 *  - Mise en vente : le vendeur autorise la clé du marché d'OM à transférer ce NFT (et rien d'autre).
 *      NFT classique : « approve » SPL sur son compte de token (1 unité).
 *      NFT Core      : plugin TransferDelegate dont l'autorité est la clé du marché.
 *  - Achat : une seule transaction signée par l'acheteur puis par la clé du marché :
 *      paiement (SOL, USDC ou le token choisi par la collection) au vendeur, 1 % à OM, royalties aux créateurs, et transfert du NFT à l'acheteur.
 *    Si une étape échoue, rien n'est fait (transaction atomique).
 *  - Retrait : le vendeur retire l'autorisation.
 * La clé du marché (NFT_MARKET_AUTHORITY_SECRET) ne paie rien et ne garde aucun fonds : elle ne fait que signer les transferts.
 */
import "server-only";
import bs58 from "bs58";
import {
  ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, type Connection,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, createApproveInstruction, createAssociatedTokenAccountIdempotentInstruction,
  createRevokeInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { addPluginV1, approvePluginAuthorityV1, createPlugin, revokePluginAuthorityV1, transferV1, PluginType } from "@metaplex-foundation/mpl-core";
import { createNoopSigner, publicKey as umiKey } from "@metaplex-foundation/umi";
import { platformPubkey } from "@/lib/solana/dbc";

export const FEE_BPS = 100; // 1 % pour OM
export const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
export const LAMPORTS = 1_000_000_000;
export const USDC_UNIT = 1_000_000;
const RENT_MIN = 890_880; // minimum pour qu'un compte SOL vide existe

/** SOL, USDC, ou l'adresse (mint) du token de paiement choisi par l'autorité de la collection */
export type Currency = string;
export const isTokenCurrency = (c: string) => c !== "SOL" && c !== "USDC" && c !== "OMUSD";
/** OMUSD, le stablecoin d'OM : accepté pour toutes les ventes dès que son adresse est configurée (NEXT_PUBLIC_OMUSD_MINT). */
export const OMUSD_MINT = process.env.NEXT_PUBLIC_OMUSD_MINT || null;

/** Monnaie de paiement : SOL natif, ou token SPL (programme classique ou Token-2022) avec ses décimales. */
export type PayInfo = { sol: true; decimals: 9 } | { sol: false; mint: PublicKey; decimals: number; program: PublicKey };
export async function payInfo(conn: Connection, cur: Currency): Promise<PayInfo> {
  if (cur === "SOL") return { sol: true, decimals: 9 };
  if (cur === "USDC") return { sol: false, mint: USDC_MINT, decimals: 6, program: TOKEN_PROGRAM_ID };
  if (cur === "OMUSD" && !OMUSD_MINT) throw new Error("OMUSD is not available yet");
  const mint = new PublicKey(cur === "OMUSD" ? OMUSD_MINT! : cur);
  const acc = await conn.getAccountInfo(mint);
  if (!acc || (!acc.owner.equals(TOKEN_PROGRAM_ID) && !acc.owner.equals(TOKEN_2022_PROGRAM_ID)) || acc.data.length < 45) throw new Error("Unknown payment token");
  return { sol: false, mint, decimals: acc.data[44], program: acc.owner };
}
export type Standard = "nft" | "core";

export type NftAsset = {
  mint: string;
  standard: Standard;
  owner: string;
  name: string;
  image: string | null;
  collection: string | null;
  collectionName: string | null;
  royaltyBps: number;
  creators: { address: string; share: number }[];
  frozen: boolean;
  delegate: string | null;
  transferDelegate: string | null; // Core : autorité du plugin TransferDelegate
  hasTransferDelegate?: boolean; // Core : le plugin existe déjà (même rendu au propriétaire après une vente ou un retrait)
};

export function marketKeypair(): Keypair {
  const s = process.env.NFT_MARKET_AUTHORITY_SECRET;
  if (!s) throw new Error("NFT market is not configured");
  return Keypair.fromSecretKey(bs58.decode(s));
}
export function marketPubkey(): PublicKey {
  const p = process.env.NFT_MARKET_AUTHORITY_PUBKEY;
  return p ? new PublicKey(p) : marketKeypair().publicKey;
}
export const marketReady = () => !!process.env.NFT_MARKET_AUTHORITY_SECRET;

/** Lecture d'un NFT par l'API DAS du RPC. Renvoie null si ce n'est pas un NFT classique ou Core. */
export async function getNftAsset(mint: string): Promise<NftAsset | null> {
  const rpc = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  if (!rpc) throw new Error("NFT reading is not configured");
  const r = await fetch(rpc, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAsset", params: { id: mint, displayOptions: { showCollectionMetadata: true } } }),
  });
  const j = await r.json().catch(() => null);
  const a = j?.result;
  if (!a) return null;
  const standard: Standard | null = a.interface === "V1_NFT" ? "nft" : a.interface === "MplCoreAsset" ? "core" : null;
  if (!standard || a.compression?.compressed) return null;
  const col = (a.grouping ?? []).find((g: { group_key: string }) => g.group_key === "collection");
  const td = a.plugins?.transfer_delegate ?? a.plugins?.transferDelegate;
  // Core : les royalties peuvent n'être que dans le plugin (pas dans « royalty » / « creators »)
  const rp = a.plugins?.royalties?.data ?? a.plugins?.royalties;
  const rpCreators = ((rp?.creators ?? []) as { address: string; percentage: number }[]).map((c) => ({ address: c.address, share: Number(c.percentage) }));
  const baseCreators = ((a.creators ?? []) as { address: string; share: number }[]).filter((c) => c.address && Number(c.share) > 0).map((c) => ({ address: c.address, share: Number(c.share) }));
  const creators = baseCreators.length ? baseCreators : rpCreators.filter((c) => c.address && c.share > 0);
  const bps = Number(a.royalty?.basis_points ?? 0) || Number(rp?.basis_points ?? 0) || 0;
  return {
    mint,
    standard,
    owner: String(a.ownership?.owner ?? ""),
    name: String(a.content?.metadata?.name ?? "NFT").slice(0, 80),
    image: a.content?.files?.[0]?.cdn_uri ?? a.content?.links?.image ?? a.content?.files?.[0]?.uri ?? null,
    collection: col?.group_value ?? null,
    collectionName: col?.collection_metadata?.name ? String(col.collection_metadata.name).slice(0, 80) : null,
    royaltyBps: Math.max(0, Math.min(10_000, bps)),
    creators,
    frozen: !!a.ownership?.frozen,
    delegate: a.ownership?.delegate ?? null,
    transferDelegate: td?.authority?.address ?? null,
    hasTransferDelegate: !!td,
  };
}

/** Compte de token qui contient le NFT classique (pas forcément l'ATA). */
export async function nftTokenAccount(conn: Connection, owner: PublicKey, mint: PublicKey): Promise<{ address: PublicKey; delegate: string | null; delegated: number; frozen: boolean } | null> {
  const res = await conn.getParsedTokenAccountsByOwner(owner, { mint });
  for (const it of res.value) {
    const info = (it.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string }; delegate?: string; delegatedAmount?: { amount?: string }; state?: string } } }).parsed?.info;
    if (info?.tokenAmount?.amount === "1") {
      return { address: it.pubkey, delegate: info.delegate ?? null, delegated: Number(info.delegatedAmount?.amount ?? 0), frozen: info.state === "frozen" };
    }
  }
  return null;
}

// ── Instructions Core (mpl-core) sans charger umi en entier ──────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const coreCtx: any = { programs: { getPublicKey: (_n: string, f: string) => umiKey(f) } };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toIx = (ix: any) => new TransactionInstruction({
  programId: new PublicKey(ix.programId),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  keys: ix.keys.map((k: any) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })),
  data: Buffer.from(ix.data),
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const coreIxs = (b: { getInstructions(): any[] }) => b.getInstructions().map(toIx);
const signerOf = (k: PublicKey) => createNoopSigner(umiKey(k.toBase58()));

function priority(): TransactionInstruction[] {
  return [ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 })];
}

/** Mise en vente : autorise la clé du marché à transférer ce NFT. */
export async function buildListIxs(conn: Connection, a: NftAsset, seller: PublicKey): Promise<TransactionInstruction[]> {
  const market = marketPubkey();
  if (a.standard === "nft") {
    const acc = await nftTokenAccount(conn, seller, new PublicKey(a.mint));
    if (!acc) throw new Error("This NFT is not in your wallet");
    if (acc.frozen) throw new Error("This NFT is locked (staked or frozen) and cannot be listed");
    return [...priority(), createApproveInstruction(acc.address, market, seller, 1)];
  }
  const asset = umiKey(a.mint);
  const owner = signerOf(seller);
  const collection = a.collection ? umiKey(a.collection) : undefined;
  if (a.transferDelegate === market.toBase58()) return priority();
  const b = a.transferDelegate !== null || a.hasTransferDelegate
    ? approvePluginAuthorityV1(coreCtx, { asset, collection, payer: owner, authority: owner, pluginType: PluginType.TransferDelegate, newAuthority: { __kind: "Address", address: umiKey(market.toBase58()) } })
    : addPluginV1(coreCtx, { asset, collection, payer: owner, authority: owner, plugin: createPlugin({ type: "TransferDelegate" }), initAuthority: { __kind: "Address", address: umiKey(market.toBase58()) } });
  return [...priority(), ...coreIxs(b)];
}

/** Retrait de la vente : enlève l'autorisation. */
export async function buildCancelIxs(conn: Connection, a: NftAsset, seller: PublicKey): Promise<TransactionInstruction[]> {
  if (a.standard === "nft") {
    const acc = await nftTokenAccount(conn, seller, new PublicKey(a.mint));
    if (!acc) return [];
    return acc.delegate ? [...priority(), createRevokeInstruction(acc.address, seller)] : [];
  }
  if (!a.transferDelegate) return [];
  const owner = signerOf(seller);
  return [...priority(), ...coreIxs(revokePluginAuthorityV1(coreCtx, { asset: umiKey(a.mint), collection: a.collection ? umiKey(a.collection) : undefined, payer: owner, authority: owner, pluginType: PluginType.TransferDelegate }))];
}

/** Répartition d'un prix (unités entières : lamports ou micro-USDC). */
export function split(priceUnits: bigint, a: Pick<NftAsset, "royaltyBps" | "creators">) {
  const fee = (priceUnits * BigInt(FEE_BPS)) / 10_000n;
  const royaltyTotal = a.creators.length ? (priceUnits * BigInt(a.royaltyBps)) / 10_000n : 0n;
  const totalShare = a.creators.reduce((s, c) => s + c.share, 0) || 100;
  const royalties = a.creators.map((c) => ({ address: c.address, amount: (royaltyTotal * BigInt(c.share)) / BigInt(totalShare) })).filter((r) => r.amount > 0n);
  const paidRoyalties = royalties.reduce((s, r) => s + r.amount, 0n);
  return { fee, royalties, royaltyTotal: paidRoyalties, seller: priceUnits - fee - paidRoyalties };
}

export const toUnits = (price: number, decimals: number) => BigInt(Math.round(price * 10 ** decimals));

/** Achat : paiement + transfert du NFT, en une transaction. La clé du marché devra signer après l'acheteur. */
/** Part d'une app partenaire (API développeurs) sur les frais d'OM d'une vente : 40 % */
export const PARTNER_NFT_SHARE_PCT = 40n;

export async function buildBuyIxs(conn: Connection, a: NftAsset, seller: PublicKey, buyer: PublicKey, price: number, cur: Currency, partner: PublicKey | null = null) {
  const market = marketPubkey();
  const pi = await payInfo(conn, cur);
  const units = toUnits(price, pi.decimals);
  const s = split(units, a);
  const ixs: TransactionInstruction[] = [...priority()];
  const fee = platformPubkey();
  // App partenaire : 40 % des frais d'OM, payés dans la même transaction (jamais pris sur le vendeur ni les royalties)
  const partnerCut = partner && !partner.equals(buyer) ? (s.fee * PARTNER_NFT_SHARE_PCT) / 100n : 0n;

  if (pi.sol) {
    // Un créateur sans compte SOL ne peut pas recevoir moins que le minimum : sa part va alors au vendeur
    const pay: { to: PublicKey; amount: bigint }[] = [{ to: seller, amount: s.seller }, { to: fee, amount: s.fee }];
    if (partnerCut > 0n && partner) {
      // Compte du partenaire inexistant et part sous le minimum : elle reste à OM
      const ok = partnerCut >= BigInt(RENT_MIN) || !!(await conn.getAccountInfo(partner).catch(() => null));
      if (ok) { pay[1].amount -= partnerCut; pay.push({ to: partner, amount: partnerCut }); }
    }
    const infos = s.royalties.length ? await conn.getMultipleAccountsInfo(s.royalties.map((r) => new PublicKey(r.address))) : [];
    s.royalties.forEach((r, i) => {
      if (!infos[i] && r.amount < BigInt(RENT_MIN)) pay[0].amount += r.amount;
      else pay.push({ to: new PublicKey(r.address), amount: r.amount });
    });
    for (const p of pay) if (p.amount > 0n) ixs.push(SystemProgram.transfer({ fromPubkey: buyer, toPubkey: p.to, lamports: p.amount }));
  } else {
    const from = getAssociatedTokenAddressSync(pi.mint, buyer, true, pi.program);
    const pay: { to: PublicKey; amount: bigint }[] = [{ to: seller, amount: s.seller }, { to: fee, amount: s.fee }, ...s.royalties.map((r) => ({ to: new PublicKey(r.address), amount: r.amount }))];
    if (partnerCut > 0n && partner) { pay[1].amount -= partnerCut; pay.push({ to: partner, amount: partnerCut }); }
    for (const p of pay) {
      if (p.amount <= 0n) continue;
      const ata = getAssociatedTokenAddressSync(pi.mint, p.to, true, pi.program);
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(buyer, ata, p.to, pi.mint, pi.program));
      ixs.push(createTransferCheckedInstruction(from, pi.mint, ata, buyer, p.amount, pi.decimals, [], pi.program));
    }
  }

  if (a.standard === "nft") {
    const mint = new PublicKey(a.mint);
    const acc = await nftTokenAccount(conn, seller, mint);
    if (!acc) throw new Error("The seller no longer holds this NFT");
    if (acc.delegate !== market.toBase58() || acc.delegated < 1) throw new Error("This listing is no longer valid");
    const dest = getAssociatedTokenAddressSync(mint, buyer, true);
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(buyer, dest, buyer, mint));
    ixs.push(createTransferCheckedInstruction(acc.address, mint, dest, market, 1, 0, [], TOKEN_PROGRAM_ID));
  } else {
    if (a.transferDelegate !== market.toBase58()) throw new Error("This listing is no longer valid");
    ixs.push(...coreIxs(transferV1(coreCtx, {
      asset: umiKey(a.mint), collection: a.collection ? umiKey(a.collection) : undefined,
      payer: signerOf(buyer), authority: signerOf(market), newOwner: umiKey(buyer.toBase58()),
    })));
  }
  return { ixs, split: s, decimals: pi.decimals };
}

/** Transaction prête à signer : l'utilisateur paie les frais réseau. */
export async function makeTx(conn: Connection, payer: PublicKey, ixs: TransactionInstruction[]): Promise<Transaction> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  tx.add(...ixs);
  return tx;
}

// Programmes que certains wallets ajoutent eux-mêmes (garde-fous, frais de priorité) : ignorés dans la comparaison
const LIGHTHOUSE = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";
const WALLET_GUARD_PROGRAMS = new Set([LIGHTHOUSE, "ComputeBudget111111111111111111111111111111"]);

/** Vrai si la transaction signée contient exactement les instructions préparées par le serveur. */
export function sameInstructions(posted: Transaction, prepared: Transaction): boolean {
  const norm = (tx: Transaction) => tx.instructions
    .filter((ix) => !WALLET_GUARD_PROGRAMS.has(ix.programId.toBase58()))
    .map((ix) => JSON.stringify([ix.programId.toBase58(), Buffer.from(ix.data).toString("base64"), ix.keys.map((k) => [k.pubkey.toBase58(), k.isSigner, k.isWritable])]));
  // Les instructions ajoutées par le wallet ne peuvent dépenser qu'avec le wallet lui-même : Lighthouse « MemoryWrite » (0)
  // et « MemoryClose » (1) paient un compte, donc jamais avec la clé du marché ni le compte d'un nouveau NFT.
  // Ses vérifications (2 et plus) ne font que lire : elles peuvent citer ces comptes (Phantom vérifie le NFT créé).
  const payer = posted.feePayer?.toBase58();
  const extraSigner = posted.instructions.some((ix) => ix.programId.toBase58() === LIGHTHOUSE && (ix.data[0] ?? 0) <= 1 && ix.keys.some((k) => k.isSigner && k.pubkey.toBase58() !== payer));
  if (extraSigner) return false;
  const a = norm(posted), b = norm(prepared);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ── Collections ─────────────────────────────────────────────────────────────
export type CollectionInfo = {
  id: string; name: string; image: string | null; description: string | null; authorities: string[];
  total: number; owners: number; holders: { owner: string; count: number }[];
};
const colCache = new Map<string, { at: number; v: CollectionInfo }>();

async function das(method: string, params: unknown) {
  const rpc = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  if (!rpc) throw new Error("NFT reading is not configured");
  const r = await fetch(rpc, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(15_000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error("NFT reading is not supported by the current RPC");
  return j.result;
}

/** Une collection : nom, image, autorités (qui peut la modifier), nombre de NFT et détenteurs (1 000 premiers NFT). Gardée 5 minutes. */
export async function getCollectionInfo(id: string): Promise<CollectionInfo | null> {
  const hit = colCache.get(id);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  const a = await das("getAsset", { id }).catch(() => null);
  const g = await das("getAssetsByGroup", { groupKey: "collection", groupValue: id, page: 1, limit: 1000 }).catch(() => null);
  if (!a && !g?.items?.length) return null;
  const items = (g?.items ?? []) as { ownership?: { owner?: string } }[];
  const by = new Map<string, number>();
  for (const it of items) { const o = it.ownership?.owner; if (o) by.set(o, (by.get(o) ?? 0) + 1); }
  const auth = new Set<string>(((a?.authorities ?? []) as { address: string }[]).map((x) => x.address));
  if (a?.interface === "MplCoreCollection" && a?.update_authority) auth.add(String(a.update_authority));
  const v: CollectionInfo = {
    id,
    name: String(a?.content?.metadata?.name ?? "Collection").slice(0, 80),
    image: a?.content?.files?.[0]?.cdn_uri ?? a?.content?.links?.image ?? a?.content?.files?.[0]?.uri ?? null,
    description: a?.content?.metadata?.description ? String(a.content.metadata.description).slice(0, 400) : null,
    authorities: [...auth],
    total: Number(g?.total ?? items.length) || items.length,
    owners: by.size,
    holders: [...by.entries()].map(([owner, count]) => ({ owner, count })).sort((x, y) => y.count - x.count).slice(0, 20),
  };
  colCache.set(id, { at: Date.now(), v });
  return v;
}
