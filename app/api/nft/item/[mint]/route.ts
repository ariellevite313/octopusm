/**
 * GET /api/nft/item/[mint] : un NFT (lu sur la chaîne), sa vente en cours sur OM, ses offres, ses dernières ventes et ses likes.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { FEE_BPS, getNftAsset } from "@/lib/nft/market";
import { isMint, nftDb } from "@/lib/nft/server";
import { withSymbols } from "@/lib/nft/rules";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  { const lim = await limited(req, "nft-item", 90); if (lim) return lim; }
  const { mint } = await params;
  if (!isMint(mint)) return NextResponse.json({ error: "Invalid NFT" }, { status: 400 });
  let asset;
  try { asset = await getNftAsset(mint); } catch { return NextResponse.json({ error: "Could not read this NFT right now" }, { status: 503 }); }
  const db = nftDb();
  if (!asset) {
    // Tout juste créé sur OM : le lecteur de la chaîne ne l'a pas encore indexé
    const { data: made } = await db.from("nft_created").select("mint, creator, name, image, royalty_bps, created_at").eq("mint", mint).maybeSingle();
    if (made && Date.now() - Date.parse(made.created_at) < 86400_000) {
      const me = await getWalletAddress().catch(() => null);
      return NextResponse.json({
        asset: { mint, standard: "core", owner: made.creator, name: made.name, image: made.image, collection: null, collectionName: null, royaltyBps: made.royalty_bps ?? 0, frozen: false },
        indexing: true, listing: null, offers: [], sales: [], likes: 0, liked: false, me, feeBps: FEE_BPS,
      });
    }
    return NextResponse.json({ error: "Only standard and Core NFTs are supported for now" }, { status: 404 });
  }
  const me = await getWalletAddress().catch(() => null);
  const [{ data: listing }, { data: offers }, { data: sales }, { count }, { data: liked }] = await Promise.all([
    db.from("nft_listings").select("id, seller, price, currency, reserved_for, reserved_until, created_at").eq("mint", mint).eq("status", "active").maybeSingle(),
    db.from("nft_offers").select("id, buyer, price, currency, status, expires_at, created_at").eq("mint", mint).in("status", ["open", "accepted"]).order("price", { ascending: false }).limit(30),
    db.from("nft_sales").select("seller, buyer, price, currency, sig, created_at").eq("mint", mint).order("created_at", { ascending: false }).limit(20),
    db.from("nft_likes").select("mint", { count: "exact", head: true }).eq("mint", mint),
    me ? db.from("nft_likes").select("mint").eq("mint", mint).eq("wallet", me).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  // Une vente dont le vendeur n'a plus le NFT n'est plus valable
  const live = listing && listing.seller === asset.owner ? (await withSymbols([listing as { currency: string }]))[0] : null;
  const now = Date.now();
  return NextResponse.json({
    asset: { mint: asset.mint, standard: asset.standard, owner: asset.owner, name: asset.name, image: asset.image, collection: asset.collection, collectionName: asset.collectionName, royaltyBps: asset.royaltyBps, frozen: asset.frozen },
    listing: live,
    offers: ((offers ?? []) as { status: string; expires_at: string }[]).filter((o) => new Date(o.expires_at).getTime() > now),
    sales: await withSymbols((sales ?? []) as { currency: string }[]),
    likes: count ?? 0,
    liked: !!liked,
    me,
    feeBps: FEE_BPS,
  });
}
