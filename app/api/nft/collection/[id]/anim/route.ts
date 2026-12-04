/**
 * POST /api/nft/collection/[id]/anim { anim: AnimId | null } : l'autorité de la collection choisit l'animation de son avatar.
 * Comme pour le profil, chaque animation demande un solde Omero minimum (celui de l'autorité).
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getCollectionInfo } from "@/lib/nft/market";
import { fail, isMint, nftDb, solanaSession } from "@/lib/nft/server";
import { isAdminCaller } from "@/lib/auth/is-admin";
import { animOf, isAnimId, omeroBalance } from "@/lib/profile-anims";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "nft-collection-anim", 20); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const { id } = await params;
  if (!isMint(id)) return fail("Invalid collection");
  const b = (await req.json().catch(() => ({}))) as { anim?: unknown };
  if (b.anim !== null && !isAnimId(b.anim)) return fail("Unknown animation");
  const info = await getCollectionInfo(id).catch(() => null);
  if (!info) return fail("Collection not found", 404);
  if (!info.authorities.includes(s.wallet) && !(await isAdminCaller())) return fail("Only the collection owner can change this", 403);
  const db = nftDb();
  if (b.anim !== null) {
    const a = animOf(b.anim as string)!;
    if (a.need > 0 && (await omeroBalance(db, s.wallet)) < a.need) return fail("Not enough Omero for this animation", 403);
  }
  const { error } = await db.from("nft_collections").upsert({ collection: id, anim: b.anim, updated_by: s.wallet, updated_at: new Date().toISOString() });
  if (error) return fail("Could not update right now", 500);
  return NextResponse.json({ ok: true });
}
