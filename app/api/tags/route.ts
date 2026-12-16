/** GET /api/tags?q= : hashtags du moment (posts des 7 derniers jours), les plus utilisés d'abord ; filtrés par début de mot. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

export const revalidate = 300;

let cache: { at: number; list: { tag: string; n: number }[] } | null = null;

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").toLowerCase().replace(/^#/, "").slice(0, 30);
  if (!cache || Date.now() - cache.at > 300_000) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (createAdminClient() as any).from("posts").select("tags").gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString()).neq("tags", "{}").eq("hidden", false).limit(3000);
    const count = new Map<string, number>();
    for (const r of (data ?? []) as { tags: string[] }[]) for (const t of r.tags ?? []) count.set(t.toLowerCase(), (count.get(t.toLowerCase()) ?? 0) + 1);
    cache = { at: Date.now(), list: [...count].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n).slice(0, 300) };
  }
  return NextResponse.json({ tags: cache.list.filter((t) => t.tag.startsWith(q)).slice(0, 8) });
}
