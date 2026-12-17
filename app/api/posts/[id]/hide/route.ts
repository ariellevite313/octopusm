/** POST /api/posts/:id/hide, masque la publication pour le wallet connecté. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { UUID_RE } from "@/lib/social/posts";
import { limited } from "@/lib/limit";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(_req, "post-hide", 60, 60_000); if (lim) return lim; }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  await admin.from("post_hides").upsert({ wallet: s.wallet, post_id: id });
  return NextResponse.json({ ok: true });
}
