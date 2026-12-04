/**
 * Création de NFT par Janus (le wallet de l'IA) : une collection Metaplex Core, puis des NFT dedans (ou seuls).
 * L'image vient d'une adresse https ou de base64 ; elle passe la modération comme celles des humains,
 * puis l'image et les métadonnées sont gardées dans le stockage public d'OM. Janus signe et paie le réseau
 * (environ 0,003 SOL par NFT). Le créateur et l'autorité sont le wallet de Janus.
 */
import { ComputeBudgetProgram, Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { createCollectionV1, createV1, pluginAuthorityPair, ruleSet } from "@metaplex-foundation/mpl-core";
import { createNoopSigner, publicKey as umiKey } from "@metaplex-foundation/umi";
import { createAdminClient } from "@/lib/supabase/server";
import { moderateImage, moderateText, moderationDown, sniffImage } from "@/lib/moderation";
import { fetchImage, ImageUrlError } from "@/lib/mcp/fetch-image";

export class NftCreateError extends Error {}
const MAX = 10 * 1024 * 1024;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;

export type NftInput = { name: string; description?: string; image_url?: string; image_base64?: string; royalty_pct?: number; attributes?: { trait_type: string; value: string }[] };

/** Nettoie le texte et lit l'image (adresse https ou base64), puis la modération. */
export async function prepareNft(i: NftInput): Promise<{ name: string; description: string; bytes: Uint8Array; type: string; bps: number; attributes: { trait_type: string; value: string }[] }> {
  const name = String(i.name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
  const description = String(i.description ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, 500);
  if (!name) throw new NftCreateError("name is required (32 characters max)");
  const pct = Number(i.royalty_pct ?? 5);
  if (!Number.isFinite(pct) || pct < 0 || pct > 10) throw new NftCreateError("royalty_pct must be between 0 and 10");
  const attributes = (Array.isArray(i.attributes) ? i.attributes : []).slice(0, 20)
    .map((a) => ({ trait_type: String(a?.trait_type ?? "").slice(0, 40), value: String(a?.value ?? "").slice(0, 60) })).filter((a) => a.trait_type && a.value);
  let bytes: Uint8Array;
  if (i.image_base64) {
    const b64 = String(i.image_base64).replace(/^data:[^,]+,/, "");
    if (b64.length > MAX * 1.4) throw new NftCreateError("image is too large (max 10 MB)");
    bytes = new Uint8Array(Buffer.from(b64, "base64"));
  } else if (i.image_url) {
    try { bytes = new Uint8Array((await fetchImage(String(i.image_url), MAX)).buf); }
    catch (e) { throw new NftCreateError(e instanceof ImageUrlError ? e.message : "could not download the image"); }
  } else throw new NftCreateError("give image_url (https) or image_base64");
  if (bytes.length > MAX) throw new NftCreateError("image is too large (max 10 MB)");
  const type = sniffImage(bytes);
  if (!type) throw new NftCreateError("the image must be a JPG, PNG, WEBP or GIF");
  const mt = await moderateText(`${name}\n${description}\n${attributes.map((a) => `${a.trait_type}: ${a.value}`).join("\n")}`);
  if (mt === "blocked") throw new NftCreateError("this text goes against the OMdotfun rules");
  const mi = await moderateImage(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, type);
  if (mi === "blocked") throw new NftCreateError("this image goes against the OMdotfun rules");
  if (moderationDown(mt) || moderationDown(mi)) throw new NftCreateError("the image check is unavailable right now, try again in a moment");
  return { name, description, bytes, type, bps: Math.round(pct * 100), attributes };
}

/** Garde l'image et les métadonnées dans le stockage d'OM. Renvoie leurs adresses publiques. */
export async function uploadNft(owner: string, id: string, p: { name: string; description: string; bytes: Uint8Array; type: string; attributes: { trait_type: string; value: string }[]; collection?: boolean; bps?: number }) {
  const ext = p.type.split("/")[1].replace("jpeg", "jpg");
  const imgPath = `${owner}/${id}.${ext}`;
  const up = await db().storage.from("nft-media").upload(imgPath, p.bytes, { contentType: p.type, upsert: false, cacheControl: "31536000" });
  if (up.error) throw new NftCreateError("could not upload the image right now");
  const image = db().storage.from("nft-media").getPublicUrl(imgPath).data.publicUrl as string;
  const meta = {
    name: p.name, symbol: "", description: p.description, image, seller_fee_basis_points: p.bps ?? 0, external_url: p.collection ? `https://omdot.fun/nft/c/${id}` : `https://omdot.fun/nft/${id}`,
    attributes: p.attributes, properties: { files: [{ uri: image, type: p.type }], category: "image", creators: [{ address: owner, share: 100 }] },
  };
  const metaPath = `${owner}/${id}.json`;
  const mu = await db().storage.from("nft-media").upload(metaPath, new TextEncoder().encode(JSON.stringify(meta)), { contentType: "application/json", upsert: false, cacheControl: "31536000" });
  if (mu.error) { await db().storage.from("nft-media").remove([imgPath]).then(() => {}, () => {}); throw new NftCreateError("could not upload the metadata right now"); }
  return { image, uri: db().storage.from("nft-media").getPublicUrl(metaPath).data.publicUrl as string };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toWeb3 = (ixs: any[]) => ixs.map((ix) => new TransactionInstruction({ programId: new PublicKey(ix.programId), keys: ix.keys.map((k: { pubkey: string; isSigner: boolean; isWritable: boolean }) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })), data: Buffer.from(ix.data) }));
const budget = () => [ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 })];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctxFor = (owner: string): any => { const u = createNoopSigner(umiKey(owner)); return { programs: { getPublicKey: (_n: string, f: string) => umiKey(f) }, identity: u, payer: u }; };
const royalties = (owner: string, bps: number) => (bps > 0 ? [pluginAuthorityPair({ type: "Royalties", data: { basisPoints: bps, creators: [{ address: umiKey(owner), percentage: 100 }], ruleSet: ruleSet("None") } })] : undefined);

/** Instructions : créer une collection Core (royalties sur la collection). */
export function collectionIxs(owner: string, col: Keypair, name: string, uri: string, bps: number) {
  const ctx = ctxFor(owner);
  return [...budget(), ...toWeb3(createCollectionV1(ctx, { collection: createNoopSigner(umiKey(col.publicKey.toBase58())), updateAuthority: umiKey(owner), payer: ctx.payer, name, uri, plugins: royalties(owner, bps) }).getInstructions())];
}

/** Instructions : créer un NFT Core dans le wallet de Janus, seul ou dans une de ses collections. */
export function assetIxs(owner: string, asset: Keypair, name: string, uri: string, bps: number, collection?: string) {
  const ctx = ctxFor(owner);
  const me = umiKey(owner);
  return [...budget(), ...toWeb3(createV1(ctx, {
    asset: createNoopSigner(umiKey(asset.publicKey.toBase58())), payer: ctx.payer, owner: me, name, uri,
    // Dans une collection : l'autorité est celle de la collection (Janus) et les royalties sont celles de la collection
    ...(collection ? { collection: umiKey(collection), authority: ctx.identity } : { updateAuthority: me, plugins: royalties(owner, bps) }),
  }).getInstructions())];
}
