/** POST /api/posts/:id/bookmark : enregistre le post dans mes signets, ou le retire (bascule). Privé : personne d'autre ne le voit. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { UUID_RE } from "@/lib/social/posts";
import { limited } from "@/lib/limit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "post-bookmark", 60, 60_000); if (lim) return lim; }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: had } = await db.from("post_bookmarks").select("post_id").eq("post_id", id).eq("wallet", s.wallet).maybeSingle();
  if (had) await db.from("post_bookmarks").delete().eq("post_id", id).eq("wallet", s.wallet);
  else {
    const { error } = await db.from("post_bookmarks").insert({ post_id: id, wallet: s.wallet });
    if (error) return NextResponse.json({ error: "Could not save right now" }, { status: 400 });
  }
  return NextResponse.json({ bookmarked: !had });
}
