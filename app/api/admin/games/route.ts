/**
 * GET  /api/admin/games : tous les jeux, cachés compris
 * POST /api/admin/games : { action: "save", id?, ...fiche } | { action: "order", ids } | { action: "delete", id }
 */
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { checkGame, isGameId } from "@/lib/games";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient() as any).from("games").select("*").order("pos").limit(200);
  return error ? fail(error.message, 500) : NextResponse.json({ games: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const now = new Date().toISOString();

  if (b.action === "save") {
    const c = checkGame(b);
    if ("error" in c) return fail(c.error);
    if (b.id !== undefined) {
      if (!isGameId(b.id)) return fail("Unknown game");
      const { data, error } = await db.from("games").update({ ...c.game, source: "admin", updated_at: now }).eq("id", b.id).select("id");
      if (error) return fail(error.message, 500);
      return data?.length ? NextResponse.json({ ok: true }) : fail("Unknown game", 404);
    }
    // Nouveau jeu : en premier de sa liste
    const { data: first } = await db.from("games").select("pos").eq("place", c.game.place).order("pos").limit(1).maybeSingle();
    const { error } = await db.from("games").insert({ ...c.game, pos: (first?.pos ?? 1) - 1 });
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "order") {
    if (!Array.isArray(b.ids) || b.ids.length > 200 || !b.ids.every(isGameId)) return fail("Invalid order");
    const res = await Promise.all((b.ids as string[]).map((id, pos) => db.from("games").update({ pos }).eq("id", id)));
    const bad = res.find((r: { error: { message: string } | null }) => r.error);
    return bad ? fail(bad.error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "delete") {
    if (!isGameId(b.id)) return fail("Unknown game");
    // Un jeu venu de Sefaco reviendrait tout seul : on le cache pour de bon au lieu de l'effacer
    const { data: kept, error: bad } = await db.from("games").update({ status: "hidden", source: "admin", updated_at: now }).eq("id", b.id).eq("source", "sefaco").select("id");
    if (bad) return fail(bad.message, 500);
    if (kept?.length) return NextResponse.json({ ok: true });
    const { error } = await db.from("games").delete().eq("id", b.id);
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  return fail("Invalid request");
}
