/** Enregistre en base l'effet d'une transaction NFT confirmée sur la chaîne. */
import "server-only";
import { nftDb, notifyNft } from "@/lib/nft/server";
import { emitWebhook } from "@/lib/v1/webhooks";

type ListPayload = {
  price: number; currency: string; offerId: string | null; reservedFor: string | null; standard: string;
  name: string; image: string | null; collection: string | null; collectionName: string | null;
};

export async function applyList(seller: string, mint: string, p: ListPayload): Promise<{ id?: string; error?: string }> {
  const db = nftDb();
  // Une seule vente active par NFT : l'ancienne (autre prix, ancien propriétaire) est remplacée
  await db.from("nft_listings").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("mint", mint).eq("status", "active");
  const reservedUntil = p.reservedFor ? new Date(Date.now() + 24 * 3600_000).toISOString() : null;
  const { data, error } = await db.from("nft_listings").insert({
    mint, seller, price: p.price, currency: p.currency, standard: p.standard, name: p.name, image: p.image,
    collection: p.collection, collection_name: p.collectionName, reserved_for: p.reservedFor, reserved_until: reservedUntil,
  }).select("id").single();
  if (error || !data) return { error: "Could not save the listing" };
  if (p.offerId) {
    await db.from("nft_offers").update({ status: "accepted", listing_id: data.id, expires_at: reservedUntil }).eq("id", p.offerId);
    if (p.reservedFor) await notifyNft(p.reservedFor, seller, { event: "offer_accepted", mint, name: p.name, price: p.price, currency: p.currency });
  }
  return { id: data.id };
}

export async function applyCancel(listingId: string) {
  await nftDb().from("nft_listings").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", listingId).eq("status", "active");
}

export async function applyBuy(buyer: string, sig: string, p: { listingId: string; mint: string; seller: string; price: number; currency: string; fee: number; royalty: number; name: string; image: string | null; collection: string | null }) {
  const db = nftDb();
  await db.from("nft_listings").update({ status: "sold", buyer, sold_sig: sig, updated_at: new Date().toISOString() }).eq("id", p.listingId);
  await db.from("nft_sales").insert({
    mint: p.mint, listing_id: p.listingId, seller: p.seller, buyer, price: p.price, currency: p.currency, fee: p.fee, royalty: p.royalty,
    collection: p.collection, name: p.name, image: p.image, sig,
  }).then(() => {}, () => {});
  // L'offre acceptée est réglée ; les autres offres sur ce NFT n'ont plus de sens (nouveau propriétaire)
  await db.from("nft_offers").update({ status: "filled" }).eq("listing_id", p.listingId).eq("status", "accepted");
  await db.from("nft_offers").update({ status: "expired" }).eq("mint", p.mint).eq("status", "open");
  await notifyNft(p.seller, buyer, { event: "sold", mint: p.mint, name: p.name, price: p.price, currency: p.currency });
  void emitWebhook("nft.sold", { mint: p.mint, name: p.name, collection: p.collection, price: p.price, currency: p.currency, seller: p.seller, buyer, signature: sig });
}
