/** GET : les 200 derniers avis, cachés compris. POST { id, action: "hide" | "show" | "delete" } */
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient() as any).from("game_reviews").select("id, game, wallet, rating, body, hidden, updated_at").order("updated_at", { ascending: false }).limit(200);
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ reviews: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id, action } = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  if (typeof id !== "string" || !UUID.test(id) || !["hide", "show", "delete"].includes(String(action))) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = (createAdminClient() as any).from("game_reviews");
  const { error } = await (action === "delete" ? t.delete().eq("id", id) : t.update({ hidden: action === "hide" }).eq("id", id));
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
}
