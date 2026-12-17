/** POST /api/statuses/:id/view : marque le statut comme vu par la personne connectée (pas l'auteur). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "status-view", 240, 60_000); if (lim) return lim; }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false }, { status: 404 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
   
  const admin = createAdminClient() as any;
  const { data: row } = await admin.from("statuses").select("wallet").eq("id", id).maybeSingle();
  if (!row || row.wallet === s.wallet) return NextResponse.json({ ok: true });
  await admin.from("status_views").upsert({ status_id: id, viewer: s.wallet }, { onConflict: "status_id,viewer", ignoreDuplicates: true });
  return NextResponse.json({ ok: true });
}
