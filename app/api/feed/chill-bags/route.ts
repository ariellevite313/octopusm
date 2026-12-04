/** GET /api/feed/chill-bags?mint= : les posts « Chill bag » d'un token (les plus récents d'abord), avec leurs auteurs. */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { createAdminClient } from "@/lib/supabase/server";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";

export const dynamic = "force-dynamic";
const ADDR = /^([1-9A-HJ-NP-Za-km-z]{32,44}|0x[0-9a-fA-F]{40})$/;

export async function GET(req: Request) {
  { const lim = await limited(req, "chill-bags", 60); if (lim) return lim; }
  const mint = new URL(req.url).searchParams.get("mint") ?? "";
  if (!ADDR.test(mint)) return NextResponse.json({ posts: [] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data, error } = await db.from("posts").select("id, author, body, created_at").eq("kind", "bag").eq("bag_mint", mint).eq("hidden", false).order("created_at", { ascending: false }).limit(40);
  if (error) return NextResponse.json({ posts: [] });
  const rows = (data ?? []) as { id: string; author: string; body: string | null; created_at: string }[];
  const profiles = await getProfiles(db, [...new Set(rows.map((r) => r.author))]).catch(() => new Map());
  return NextResponse.json({
    posts: rows.map((r) => {
      const p = profiles.get(r.author);
      return { id: r.id, wallet: r.author, name: p?.name ?? `${r.author.slice(0, 4)}…${r.author.slice(-4)}`, avatar: avatarOr(p?.avatar_src ?? null), body: String(r.body ?? "").slice(0, 280), time: Math.floor(Date.parse(r.created_at) / 1000) };
    }),
  }, { headers: { "Cache-Control": "public, max-age=20" } });
}
