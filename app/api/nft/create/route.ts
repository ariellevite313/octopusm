/**
 * POST /api/nft/create (multipart : file, name, description, royalty) : crée un NFT Core dans le wallet connecté.
 * L'image (JPG, PNG, WEBP ou GIF, 10 Mo au plus) et ses métadonnées sont gardées dans le stockage public d'OM.
 * Renvoie { id, tx, mint } : la transaction à faire signer par le wallet, puis à envoyer à /api/nft/tx
 * (le serveur ajoute la signature du nouveau compte du NFT). Le créateur paie seulement le réseau (environ 0,003 SOL).
 */
import { Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { NextResponse } from "next/server";
import { createV1, pluginAuthorityPair, ruleSet } from "@metaplex-foundation/mpl-core";
import { createNoopSigner, publicKey as umiKey } from "@metaplex-foundation/umi";
import { TransactionInstruction, ComputeBudgetProgram } from "@solana/web3.js";
import { limited } from "@/lib/limit";
import { sniffImage, moderateImage, moderateText, isBanned } from "@/lib/moderation";
import { solanaConnection } from "@/lib/solana/rpc";
import { makeTx } from "@/lib/nft/market";
import { fail, nftDb, solanaSession } from "@/lib/nft/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX = 10 * 1024 * 1024;

export async function POST(req: Request) {
  // Toujours une réponse JSON lisible (jamais une page d'erreur), et la vraie cause dans les journaux
  try { return await create(req); }
  catch (e) { console.error("[nft-create]", e instanceof Error ? e.message : e); return fail("Could not prepare your NFT right now", 500); }
}

async function create(req: Request) {
  { const lim = await limited(req, "nft-create", 10, 3600_000); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  if (await isBanned(s.wallet, true)) return fail("This account is suspended", 403);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  const name = String(form?.get("name") ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
  const description = String(form?.get("description") ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, 500);
  const royalty = Math.max(0, Math.min(10, Number(form?.get("royalty") ?? 5) || 0));
  const bps = Math.round(royalty * 100);
  if (!file) return fail("Add an image");
  if (!name) return fail("Give your NFT a name");
  if (file.size > MAX) return fail("File too large. Max 10MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return fail("Use a JPG, PNG, WEBP or GIF image");
  if ((await moderateText(`${name}\n${description}`)) === "blocked") return fail("This text goes against our rules");
  if ((await moderateImage(bytes.buffer as ArrayBuffer, type)) === "blocked") return fail("This image goes against our rules");

  const db = nftDb();
  const asset = Keypair.generate();
  const id = asset.publicKey.toBase58();
  const ext = type.split("/")[1].replace("jpeg", "jpg");
  const imgPath = `${s.wallet}/${id}.${ext}`;
  const up = await db.storage.from("nft-media").upload(imgPath, bytes, { contentType: type, upsert: false });
  if (up.error) return fail("Could not upload the image right now", 500);
  const image = db.storage.from("nft-media").getPublicUrl(imgPath).data.publicUrl as string;
  const meta = {
    name, description, image, external_url: `https://omdot.fun/nft/${id}`,
    attributes: [], properties: { files: [{ uri: image, type }], category: "image", creators: [{ address: s.wallet, share: 100 }] },
  };
  const metaPath = `${s.wallet}/${id}.json`;
  const mu = await db.storage.from("nft-media").upload(metaPath, new TextEncoder().encode(JSON.stringify(meta)), { contentType: "application/json", upsert: false });
  if (mu.error) return fail("Could not upload the image right now", 500);
  const uri = db.storage.from("nft-media").getPublicUrl(metaPath).data.publicUrl as string;

  const me = umiKey(s.wallet);
  const user = createNoopSigner(me);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctx: any = { programs: { getPublicKey: (_n: string, f: string) => umiKey(f) }, identity: user, payer: user };
  const built = createV1(ctx, {
    asset: createNoopSigner(umiKey(id)), payer: user, owner: me, updateAuthority: me, name, uri,
    plugins: royalty > 0 ? [pluginAuthorityPair({ type: "Royalties", data: { basisPoints: bps, creators: [{ address: me, percentage: 100 }], ruleSet: ruleSet("None") } })] : undefined,
  }).getInstructions();
  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...built.map((ix: any) => new TransactionInstruction({ programId: new PublicKey(ix.programId), keys: ix.keys.map((k: any) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })), data: Buffer.from(ix.data) })),
  ];
  const tx = await makeTx(solanaConnection(), new PublicKey(s.wallet), ixs);
  const { data: p, error } = await db.from("nft_pending").insert({
    kind: "mint", wallet: s.wallet, mint: id,
    payload: { name, image, uri, royaltyBps: bps, assetSecret: bs58.encode(asset.secretKey), lastValidBlockHeight: tx.lastValidBlockHeight },
    tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
  }).select("id, tx").single();
  if (error || !p) return fail("Could not prepare your NFT right now", 500);
  return NextResponse.json({ id: p.id, tx: p.tx, mint: id });
}
