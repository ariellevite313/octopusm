/** DELETE /api/stickers/:id : retire un de mes stickers (il ne s'affiche plus nulle part). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { isAdminCaller } from "@/lib/auth/is-admin";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: row } = await admin.from("user_stickers").select("wallet").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.wallet !== s.wallet && !(await isAdminCaller())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await admin.from("user_stickers").update({ hidden: true }).eq("id", id);
  return NextResponse.json({ ok: true });
}
