/** GET /api/bookmarks?before= : mes posts enregistrés, du plus récent au plus ancien (30 par page). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { enrichPosts, POST_COLUMNS } from "@/lib/social/posts";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const before = new URL(req.url).searchParams.get("before");
  let q = db.from("post_bookmarks").select("post_id, created_at").eq("wallet", s.wallet).order("created_at", { ascending: false }).limit(30);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("created_at", before);
  const { data: marks, error } = await q;
  if (error) return NextResponse.json({ posts: [], next: null });
  const list = (marks ?? []) as { post_id: string; created_at: string }[];
  if (!list.length) return NextResponse.json({ posts: [], next: null });
  const { data: rows } = await db.from("posts").select(POST_COLUMNS).in("id", list.map((m) => m.post_id)).eq("hidden", false);
  const enriched = await enrichPosts(db, rows ?? [], s.wallet);
  const byId = new Map(enriched.map((p) => [p.id, p]));
  const posts = list.map((m) => byId.get(m.post_id)).filter(Boolean);
  return NextResponse.json({ posts, next: list.length === 30 ? list[list.length - 1].created_at : null });
}
