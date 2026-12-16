/**
 * POST /api/admin/remove { kind: "hackathon" | "squad" | "store", id, restore? } : un admin retire (ou remet) un élément public.
 * - hackathon : le projet passe en « excluded » (hors liste, classement et votes)
 * - squad     : la squad est masquée
 * - store     : l'app de l'OM Store est masquée
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdminApi } from "@/lib/auth/require-admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { kind?: string; id?: string; restore?: boolean };
  const id = String(b.id ?? "");
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const back = !!b.restore;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  let res: { error: { message: string } | null };
  if (b.kind === "hackathon") res = await db.from("hackathon_projects").update({ status: back ? "approved" : "excluded" }).eq("id", id);
  else if (b.kind === "squad") res = await db.from("squads").update({ hidden: !back }).eq("id", id);
  else if (b.kind === "store") {
    res = await db.from("discover_apps").update({ status: back ? "live" : "hidden" }).eq("id", id);
    if (!res.error && !back) await db.from("discover_reports").update({ status: "done" }).eq("app_id", id).eq("status", "open");
  } else return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  if (res.error) { console.error("[admin-remove]", b.kind, res.error.message); return NextResponse.json({ error: "Failed" }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
