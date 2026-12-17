/** DELETE /api/statuses/:id : l'auteur (ou l'admin) retire son statut. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { isAdminCaller } from "@/lib/auth/is-admin";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
   
  const admin = createAdminClient() as any;
  const { data: row } = await admin.from("statuses").select("wallet").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.wallet !== s.wallet && !(await isAdminCaller())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await admin.from("statuses").update({ hidden: true }).eq("id", id);
  return NextResponse.json({ ok: true });
}
