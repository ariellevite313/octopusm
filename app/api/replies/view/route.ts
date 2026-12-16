/** POST /api/replies/view { ids }, compte une vue unique par wallet (ou par IP) sur des commentaires. */
import { getIp } from "@/lib/v1/helpers";
import { limited } from "@/lib/limit";
import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { UUID_RE } from "@/lib/social/posts";

export async function POST(req: Request) {
  { const lim = await limited(req, "reply-view", 60); if (lim) return lim; }
  const body = await req.json().catch(() => null) as { ids?: unknown } | null;
  const ids = [...new Set(Array.isArray(body?.ids) ? body!.ids.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)) : [])].slice(0, 50);
  if (!ids.length) return NextResponse.json({ counted: 0 });
  const w = await getWalletAddress();
  const viewer = w ? `w:${w.toLowerCase()}` : `ip:${createHash("sha256").update(getIp(req)).digest("hex").slice(0, 24)}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data, error } = await admin.from("post_reply_views").upsert(ids.map((reply_id) => ({ reply_id, viewer })), { onConflict: "reply_id,viewer", ignoreDuplicates: true }).select("reply_id");
  if (error) return NextResponse.json({ counted: 0 });
  const fresh = ((data ?? []) as { reply_id: string }[]).map((r) => r.reply_id);
  for (const id of fresh) {
    const { count } = await admin.from("post_reply_views").select("reply_id", { count: "exact", head: true }).eq("reply_id", id);
    await admin.from("post_replies").update({ view_count: count ?? 0 }).eq("id", id);
  }
  return NextResponse.json({ counted: fresh.length });
}
