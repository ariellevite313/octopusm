/**
 * POST /api/nft/launch (multipart : name, description, max_supply, royalty, image, banner) : lance une collection sur OM.
 * Le nombre de NFT est fixé ici pour toujours (10 000 au plus). Crée la collection Metaplex Core dans le wallet connecté
 * (il en reste l'autorité). Renvoie { id, tx, mint } à faire signer puis à envoyer à /api/nft/tx.
 * GET /api/nft/launch : mes collections lancées (pour y ajouter des NFT).
 */
import { Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { NextResponse } from "next/server";
import { createCollectionV1, pluginAuthorityPair, ruleSet } from "@metaplex-foundation/mpl-core";
import { createNoopSigner, publicKey as umiKey } from "@metaplex-foundation/umi";
import { limited } from "@/lib/limit";
import { isBanned } from "@/lib/moderation";
import { rateHit } from "@/lib/rate-limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { makeTx } from "@/lib/nft/market";
import { fail, nftDb, solanaSession } from "@/lib/nft/server";
import { NFT_MAX_SUPPLY, checkImage, checkText, cleanText, extOf, putMedia, toWeb3, umiCtx } from "@/lib/nft/build";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const { data } = await nftDb().from("nft_launches").select("collection, name, image, banner, max_supply, minted, reserved, created_at").eq("creator", s.wallet).order("created_at", { ascending: false }).limit(50);
  return NextResponse.json({ collections: data ?? [] });
}

export async function POST(req: Request) {
  try { return await launch(req); }
  catch (e) { console.error("[nft-launch]", e instanceof Error ? e.message : e); return fail("Could not prepare your collection right now", 500); }
}

async function launch(req: Request) {
  { const lim = await limited(req, "nft-launch", 5, 3600_000); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  if (await isBanned(s.wallet, true)) return fail("This account is suspended", 403);
  if (!(await rateHit(`nft-launch:${s.wallet}`, 5, 3600_000))) return fail("Too many requests, slow down", 429);
  const form = await req.formData().catch(() => null);
  const name = cleanText(form?.get("name"), 32);
  const description = cleanText(form?.get("description"), 1000, true);
  const supply = Math.floor(Number(form?.get("max_supply") ?? 0));
  const royalty = Math.max(0, Math.min(10, Number(form?.get("royalty") ?? 5) || 0));
  const bps = Math.round(royalty * 100);
  if (!name) return fail("Give your collection a name");
  if (!Number.isFinite(supply) || supply < 1 || supply > NFT_MAX_SUPPLY) return fail("The number of NFTs must be between 1 and 10,000");
  const t = await checkText(`${name}\n${description}`);
  if (t) return fail(t, 400);
  const logo = await checkImage(form?.get("image") as File | null);
  if ("error" in logo) return fail(logo.error === "Add an image" ? "Add a collection image" : logo.error, logo.status ?? 400);
  const bannerFile = form?.get("banner") as File | null;
  const banner = bannerFile && bannerFile.size ? await checkImage(bannerFile) : null;
  if (banner && "error" in banner) return fail(banner.error, banner.status ?? 400);

  const db = nftDb();
  const col = Keypair.generate();
  const id = col.publicKey.toBase58();
  const base = `${s.wallet}/c/${id}`;
  const image = await putMedia(db, `${base}/logo.${extOf(logo.type)}`, logo.bytes, logo.type);
  const bannerUrl = banner && !("error" in banner) ? await putMedia(db, `${base}/banner.${extOf(banner.type)}`, banner.bytes, banner.type) : null;
  if (!image) return fail("Could not upload the image right now", 500);
  const meta = { name, symbol: "", description, image, banner: bannerUrl, external_url: `https://omdot.fun/nft/c/${id}`, seller_fee_basis_points: bps, properties: { max_supply: supply, creators: [{ address: s.wallet, share: 100 }] } };
  const uri = await putMedia(db, `${base}/collection.json`, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  if (!uri) return fail("Could not upload the image right now", 500);

  const { ctx, user, me } = umiCtx(s.wallet);
  const built = createCollectionV1(ctx, {
    collection: createNoopSigner(umiKey(id)), payer: user, updateAuthority: me, name, uri,
    plugins: bps > 0 ? [pluginAuthorityPair({ type: "Royalties", data: { basisPoints: bps, creators: [{ address: me, percentage: 100 }], ruleSet: ruleSet("None") } })] : undefined,
  }).getInstructions();
  const tx = await makeTx(solanaConnection(), new PublicKey(s.wallet), toWeb3(built));
  const { data: p, error } = await db.from("nft_pending").insert({
    kind: "collection", wallet: s.wallet, mint: id,
    payload: { name, description, image, banner: bannerUrl, uri, maxSupply: supply, royaltyBps: bps, assetSecret: bs58.encode(col.secretKey), lastValidBlockHeight: tx.lastValidBlockHeight },
    tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
  }).select("id, tx").single();
  if (error || !p) return fail("Could not prepare your collection right now", 500);
  return NextResponse.json({ id: p.id, tx: p.tx, mint: id });
}
