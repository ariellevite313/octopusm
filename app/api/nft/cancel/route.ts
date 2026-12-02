/**
 * POST /api/nft/cancel { listingId } : retire un NFT de la vente.
 * Renvoie { id, tx } (retrait de l'autorisation à faire signer) ou { done: true } s'il n'y a rien à retirer sur la chaîne.
 */
import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { buildCancelIxs, getNftAsset, makeTx } from "@/lib/nft/market";
import { applyCancel } from "@/lib/nft/apply";
import { fail, isUuid, nftDb, solanaSession } from "@/lib/nft/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  { const lim = await limited(req, "nft-cancel", 20); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { listingId?: unknown };
  if (!isUuid(b.listingId)) return fail("Invalid listing");
  const db = nftDb();
  const { data: l } = await db.from("nft_listings").select("id, mint, seller, status").eq("id", b.listingId).maybeSingle();
  if (!l || l.seller !== s.wallet) return fail("Listing not found", 404);
  if (l.status !== "active" && l.status !== "hidden") return fail("This NFT is not for sale", 409);

  let asset = null;
  try { asset = await getNftAsset(l.mint); } catch { /* lecture impossible : retrait en base seulement */ }
  const conn = solanaConnection();
  const ixs = asset && asset.owner === s.wallet ? await buildCancelIxs(conn, asset, new PublicKey(s.wallet)).catch(() => []) : [];
  if (!ixs.length) { await applyCancel(l.id); return NextResponse.json({ done: true }); }

  const tx = await makeTx(conn, new PublicKey(s.wallet), ixs);
  const { data: p, error } = await db.from("nft_pending").insert({
    kind: "cancel", wallet: s.wallet, mint: l.mint, payload: { listingId: l.id, lastValidBlockHeight: tx.lastValidBlockHeight },
    tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
  }).select("id, tx").single();
  if (error || !p) return fail("Could not prepare this right now", 500);
  return NextResponse.json({ id: p.id, tx: p.tx });
}
