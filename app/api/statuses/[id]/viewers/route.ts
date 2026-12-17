/** GET /api/statuses/:id/viewers : qui a vu mon statut (auteur seulement). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ viewers: [] }, { status: 404 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
   
  const admin = createAdminClient() as any;
  const { data: row } = await admin.from("statuses").select("wallet").eq("id", id).maybeSingle();
  if (!row || row.wallet !== s.wallet) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { data } = await admin.from("status_views").select("viewer, viewed_at").eq("status_id", id).order("viewed_at", { ascending: false }).limit(500);
  const rows = (data ?? []) as { viewer: string; viewed_at: string }[];
  const p = await getProfiles(admin, rows.map((r) => r.viewer));
  return NextResponse.json({ viewers: rows.map((r) => ({ wallet: r.viewer, at: r.viewed_at, name: p.get(r.viewer)?.name ?? null, username: p.get(r.viewer)?.username ?? null, avatar: p.get(r.viewer)?.avatar_src ?? null })) });
}
