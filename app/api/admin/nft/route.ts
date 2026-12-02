/**
 * Admin du marché NFT.
 *   GET  /api/admin/nft                             : NFT signalés (avec le nombre de signalements) et ventes masquées
 *   POST /api/admin/nft { listingId, hide: boolean } : masque une vente (elle n'apparaît plus et ne peut plus être achetée) ou la remet
 */
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { isUuid, nftDb } from "@/lib/nft/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const db = nftDb();
  const { data: reports } = await db.from("nft_reports").select("mint, reason, created_at").order("created_at", { ascending: false }).limit(500);
  const by = new Map<string, { mint: string; count: number; reasons: Record<string, number>; last: string }>();
  for (const r of (reports ?? []) as { mint: string; reason: string; created_at: string }[]) {
    const e = by.get(r.mint) ?? { mint: r.mint, count: 0, reasons: {}, last: r.created_at };
    e.count++; e.reasons[r.reason] = (e.reasons[r.reason] ?? 0) + 1;
    by.set(r.mint, e);
  }
  const mints = [...by.keys()];
  const { data: listings } = mints.length
    ? await db.from("nft_listings").select("id, mint, name, image, seller, price, currency, status").in("mint", mints).in("status", ["active", "hidden"])
    : { data: [] };
  const lmap = new Map(((listings ?? []) as { mint: string }[]).map((l) => [l.mint, l]));
  return NextResponse.json({ items: [...by.values()].sort((a, b) => b.count - a.count).map((e) => ({ ...e, listing: lmap.get(e.mint) ?? null })) });
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { listingId?: unknown; hide?: unknown };
  if (!isUuid(b.listingId)) return NextResponse.json({ error: "Invalid listing" }, { status: 400 });
  const db = nftDb();
  const { error } = await db.from("nft_listings").update({ status: b.hide === false ? "active" : "hidden", updated_at: new Date().toISOString() })
    .eq("id", b.listingId).in("status", b.hide === false ? ["hidden"] : ["active"]);
  if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
