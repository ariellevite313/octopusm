/** POST /api/profile/pin { postId | null } : épingle un de mes posts en haut de mon profil (null = désépingler). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { normWallet } from "@/lib/social/posts";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  { const lim = await limited(req, "profile-pin", 20, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const body = (await req.json().catch(() => null)) as { postId?: string | null } | null;
  const postId = body?.postId ?? null;
  if (postId !== null && !UUID.test(String(postId))) return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  if (postId) {
    const { data: p } = await db.from("posts").select("id, author, hidden").eq("id", postId).maybeSingle();
    if (!p || p.hidden || normWallet(p.author) !== s.wallet) return NextResponse.json({ error: "You can only pin your own posts" }, { status: 403 });
  }
  const { error } = await db.from("wallets").update({ pinned_post_id: postId }).eq("address", s.wallet);
  if (error) return NextResponse.json({ error: "Could not save right now" }, { status: 500 });
  return NextResponse.json({ ok: true, pinned: postId });
}
