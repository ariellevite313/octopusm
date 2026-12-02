/**
 * POST /api/nft/offers/[id] { action: "cancel" | "decline" } : l'acheteur retire son offre, ou le propriétaire la refuse.
 * Pour accepter une offre, le propriétaire passe par /api/nft/list avec offerId (vente réservée à cet acheteur).
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { fail, isUuid, nftDb, solanaSession } from "@/lib/nft/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "nft-offer-act", 30); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const { id } = await params;
  if (!isUuid(id)) return fail("Invalid offer");
  const b = (await req.json().catch(() => ({}))) as { action?: unknown };
  const db = nftDb();
  const { data: o } = await db.from("nft_offers").select("id, buyer, owner, status").eq("id", id).maybeSingle();
  if (!o) return fail("Offer not found", 404);
  if (b.action === "cancel") {
    if (o.buyer !== s.wallet) return fail("Offer not found", 404);
    if (o.status !== "open") return fail("This offer is no longer open", 409);
    await db.from("nft_offers").update({ status: "cancelled" }).eq("id", id);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "decline") {
    if (o.owner !== s.wallet) return fail("Offer not found", 404);
    if (o.status !== "open") return fail("This offer is no longer open", 409);
    await db.from("nft_offers").update({ status: "declined" }).eq("id", id);
    return NextResponse.json({ ok: true });
  }
  return fail("Invalid action");
}
