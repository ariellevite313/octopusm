/**
 * POST /api/nft/list { mint, price, currency, offerId? } : prépare la mise en vente d'un NFT du wallet connecté.
 * Renvoie { id, tx } : la transaction (autorisation donnée à la clé du marché) à faire signer par le wallet,
 * puis à envoyer à /api/nft/tx. Avec offerId : accepte une offre (vente réservée à cet acheteur pendant 24 h).
 */
import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { buildListIxs, getNftAsset, makeTx, marketReady } from "@/lib/nft/market";
import { fail, isCurrency, isMint, isUuid, nftDb, parsePrice, solanaSession } from "@/lib/nft/server";
import { floorBlock, getRules } from "@/lib/nft/rules";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  { const lim = await limited(req, "nft-list", 20); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  if (!marketReady()) return fail("The NFT market is not open yet", 503);
  const b = (await req.json().catch(() => ({}))) as { mint?: unknown; price?: unknown; currency?: unknown; offerId?: unknown };
  if (!isMint(b.mint)) return fail("Invalid NFT");
  const db = nftDb();

  let price = parsePrice(b.price);
  let currency: string | null = isCurrency(b.currency) ? b.currency : null;
  // Token de la collection (adresse) : vérifié plus bas avec les règles de la collection
  const tokenCur = !currency && isMint(b.currency) ? b.currency : null;
  let reservedFor: string | null = null;
  let offerId: string | null = null;
  if (b.offerId != null) {
    if (!isUuid(b.offerId)) return fail("Invalid offer");
    const { data: o } = await db.from("nft_offers").select("id, mint, buyer, price, currency, status, expires_at").eq("id", b.offerId).maybeSingle();
    if (!o || o.mint !== b.mint) return fail("Offer not found", 404);
    if (o.status !== "open" || new Date(o.expires_at).getTime() < Date.now()) return fail("This offer is no longer open", 409);
    price = Number(o.price); currency = o.currency; reservedFor = o.buyer; offerId = o.id;
  }
  if (!price) return fail("Enter a valid price");
  if (!currency && !tokenCur) return fail("Choose SOL or USDC");

  let asset;
  try { asset = await getNftAsset(b.mint); } catch { return fail("Could not read this NFT right now", 503); }
  if (!asset) return fail("Only standard and Core NFTs can be listed for now");
  if (asset.owner !== s.wallet) return fail("This NFT is not in your wallet", 403);
  if (asset.frozen && asset.standard === "nft") return fail("This NFT is locked (staked or frozen) and cannot be listed");
  if (reservedFor === s.wallet) return fail("You cannot accept your own offer");
  if (tokenCur) {
    const r = asset.collection ? await getRules(asset.collection) : null;
    if (!r?.pay_mint || r.pay_mint !== tokenCur) return fail("This collection does not accept this token");
    currency = tokenCur;
  }
  if (asset.collection) { const low = await floorBlock(asset.collection, price, currency!); if (low) return fail(low); }

  const conn = solanaConnection();
  const seller = new PublicKey(s.wallet);
  let ixs;
  try { ixs = await buildListIxs(conn, asset, seller); } catch (e) { return fail((e as Error).message); }

  const payload = {
    price, currency: currency!, offerId, reservedFor, standard: asset.standard, name: asset.name, image: asset.image,
    collection: asset.collection, collectionName: asset.collectionName,
  };
  // Déjà autorisé (Core) : la mise en vente est enregistrée tout de suite
  if (ixs.every((ix) => ix.programId.toBase58() === "ComputeBudget111111111111111111111111111111")) {
    const { applyList } = await import("@/lib/nft/apply");
    const r = await applyList(s.wallet, b.mint, payload);
    return r.error ? fail(r.error, 409) : NextResponse.json({ done: true, listingId: r.id });
  }

  const tx = await makeTx(conn, seller, ixs);
  const { data: p, error } = await db.from("nft_pending").insert({
    kind: "list", wallet: s.wallet, mint: b.mint,
    payload: { ...payload, lastValidBlockHeight: tx.lastValidBlockHeight },
    tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
  }).select("id, tx").single();
  if (error || !p) return fail("Could not prepare the listing right now", 500);
  return NextResponse.json({ id: p.id, tx: p.tx });
}
