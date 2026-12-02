/**
 * Offres sur un NFT (rien n'est bloqué : si le propriétaire accepte, l'acheteur confirme et paie).
 *   GET  /api/nft/offers                    : mes offres faites et reçues
 *   POST /api/nft/offers { mint, price, currency } : faire une offre (valable 7 jours)
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getNftAsset } from "@/lib/nft/market";
import { fail, isCurrency, isMint, nftDb, notifyNft, parsePrice, solanaSession } from "@/lib/nft/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "nft-offers", 60); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const db = nftDb();
  const cols = "id, mint, buyer, owner, price, currency, status, listing_id, expires_at, created_at";
  const [{ data: made }, { data: received }] = await Promise.all([
    db.from("nft_offers").select(cols).eq("buyer", s.wallet).in("status", ["open", "accepted"]).order("created_at", { ascending: false }).limit(50),
    db.from("nft_offers").select(cols).eq("owner", s.wallet).eq("status", "open").order("price", { ascending: false }).limit(50),
  ]);
  return NextResponse.json({ made: made ?? [], received: received ?? [] });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "nft-offer", 15); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { mint?: unknown; price?: unknown; currency?: unknown };
  if (!isMint(b.mint)) return fail("Invalid NFT");
  const price = parsePrice(b.price);
  if (!price) return fail("Enter a valid price");
  if (!isCurrency(b.currency)) return fail("Choose SOL or USDC");
  let asset;
  try { asset = await getNftAsset(b.mint); } catch { return fail("Could not read this NFT right now", 503); }
  if (!asset) return fail("Only standard and Core NFTs are supported for now", 404);
  if (asset.owner === s.wallet) return fail("This NFT is already yours");
  const db = nftDb();
  // Une offre ouverte par acheteur et par NFT : la nouvelle remplace l'ancienne
  await db.from("nft_offers").update({ status: "cancelled" }).eq("mint", b.mint).eq("buyer", s.wallet).eq("status", "open");
  const row = { mint: b.mint, buyer: s.wallet, owner: asset.owner, price, currency: b.currency };
  let { data, error } = await db.from("nft_offers").insert({ ...row, collection: asset.collection }).select("id").single();
  // Colonne « collection » ajoutée par 20261230_nft_collections.sql : sans elle, l'offre part quand même
  if (error) ({ data, error } = await db.from("nft_offers").insert(row).select("id").single());
  if (error || !data) return fail("Could not send the offer right now", 500);
  await notifyNft(asset.owner, s.wallet, { event: "offer", mint: b.mint, name: asset.name, price, currency: b.currency });
  return NextResponse.json({ id: data.id });
}
