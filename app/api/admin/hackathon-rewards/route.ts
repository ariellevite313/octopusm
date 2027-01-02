/**
 * Récompenses du hackathon à payer (admins seulement).
 * GET  : la liste, avec les montants de l'équipe et de chaque voteur.
 * POST { projectId, paid, note? } : noter une récompense comme payée (ou annuler). Ne déplace aucun argent.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdminApi } from "@/lib/auth/require-admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data, error } = await db.from("hackathon_rewards")
    .select("project_id, amount_usd, volume_usd, team_wallet, team_usd, voters, earned_at, paid_at, paid_note, hackathon_projects(name, status)").order("earned_at", { ascending: false }).limit(500);
  if (error) return NextResponse.json({ error: "Could not load the rewards" }, { status: 500 });
  return NextResponse.json({ rewards: data ?? [] });
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { projectId?: string; paid?: boolean; note?: string };
  const id = String(b.projectId ?? "");
  if (!UUID.test(id) || typeof b.paid !== "boolean") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 200) || null : null;
  const { data, error } = await db.from("hackathon_rewards")
    .update(b.paid ? { paid_at: new Date().toISOString(), paid_note: note } : { paid_at: null, paid_note: null }).eq("project_id", id).select("project_id");
  if (error) return NextResponse.json({ error: "Failed" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Reward not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
