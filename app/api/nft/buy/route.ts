/**
 * POST /api/nft/buy { listingId } : prépare l'achat d'un NFT en vente.
 * Renvoie { id, tx } : la transaction (paiement + transfert du NFT) à faire signer par le wallet de l'acheteur,
 * puis à envoyer à /api/nft/tx, où la clé du marché ajoute sa signature.
 */
import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { buildBuyIxs, getNftAsset, makeTx, marketReady } from "@/lib/nft/market";
import { floorBlock } from "@/lib/nft/rules";
import { currentPartner } from "@/lib/v1/partner-context";
import { fail, isUuid, nftDb, solanaSession } from "@/lib/nft/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  { const lim = await limited(req, "nft-buy", 20); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  if (!marketReady()) return fail("The NFT market is not open yet", 503);
  const b = (await req.json().catch(() => ({}))) as { listingId?: unknown };
  if (!isUuid(b.listingId)) return fail("Invalid listing");
  const db = nftDb();
  const { data: l } = await db.from("nft_listings").select("*").eq("id", b.listingId).maybeSingle();
  if (!l || l.status !== "active") return fail("This NFT is no longer for sale", 409);
  if (l.seller === s.wallet) return fail("This is your own NFT");
  if (l.reserved_for) {
    if (l.reserved_for !== s.wallet) return fail("This NFT is reserved for another buyer", 403);
    if (l.reserved_until && new Date(l.reserved_until).getTime() < Date.now()) return fail("This accepted offer has expired", 409);
  }

  // Plancher de la collection (il monte chaque année) : jamais de vente en dessous sur OM
  if (l.collection) { const low = await floorBlock(l.collection, Number(l.price), l.currency); if (low) return fail(low, 409); }

  let asset;
  try { asset = await getNftAsset(l.mint); } catch { return fail("Could not read this NFT right now", 503); }
  if (!asset || asset.owner !== l.seller) {
    // Le vendeur ne l'a plus : l'annonce n'est plus valable
    await db.from("nft_listings").update({ status: "stale", updated_at: new Date().toISOString() }).eq("id", l.id);
    return fail("This NFT is no longer for sale", 409);
  }

  const conn = solanaConnection();
  const buyer = new PublicKey(s.wallet);
  let built;
  // App partenaire (API développeurs) : posée par le serveur seulement, jamais par la requête
  const partner = currentPartner();
  try { built = await buildBuyIxs(conn, asset, new PublicKey(l.seller), buyer, Number(l.price), l.currency, partner ? new PublicKey(partner.payout) : null); }
  catch (e) {
    const m = (e as Error).message;
    if (/no longer/i.test(m)) await db.from("nft_listings").update({ status: "stale", updated_at: new Date().toISOString() }).eq("id", l.id);
    return fail(m, 409);
  }
  const tx = await makeTx(conn, buyer, built.ixs);

  // Essai à blanc : solde insuffisant ou annonce cassée, on le dit avant de faire signer
  try {
    const sim = await conn.simulateTransaction(tx);
    if (sim.value.err) {
      const logs = (sim.value.logs ?? []).join(" ");
      if (/insufficient (funds|lamports)/i.test(logs) || /0x1\b/.test(logs)) return fail(l.currency === "SOL" ? "Not enough SOL for this purchase" : l.currency === "USDC" ? "Not enough USDC for this purchase" : "Not enough of the payment token for this purchase", 402);
      console.warn("[nft/buy] simulation failed", sim.value.err, logs.slice(0, 500));
      return fail("This purchase would fail right now. Try again in a moment.", 409);
    }
  } catch { /* simulation indisponible : le wallet fera son propre contrôle */ }

  const unit = 10 ** built.decimals;
  const { data: p, error } = await db.from("nft_pending").insert({
    kind: "buy", wallet: s.wallet, mint: l.mint,
    payload: {
      listingId: l.id, seller: l.seller, price: Number(l.price), currency: l.currency, name: l.name, image: l.image, collection: l.collection,
      fee: Number(built.split.fee) / unit, royalty: Number(built.split.royaltyTotal) / unit, lastValidBlockHeight: tx.lastValidBlockHeight,
    },
    tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
  }).select("id, tx").single();
  if (error || !p) return fail("Could not prepare the purchase right now", 500);
  return NextResponse.json({ id: p.id, tx: p.tx });
}
