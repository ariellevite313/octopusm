/**
 * GET  /api/games          : jeux visibles (jouables ou annoncés), avec les parties lancées depuis OM
 * POST /api/games { id }   : une partie lancée (comptée une fois par jeu et par connexion toutes les 30 minutes)
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { isGameId } from "@/lib/games";
import { syncGames } from "@/lib/games-sync";
import { rateHit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { getIp } from "@/lib/v1/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "games", 60); if (lim) return lim; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  await syncGames(db); // nouveaux jeux de Sefaco, au plus toutes les 20 secondes
  const { data, error } = await db.from("games")
    .select("id, name, description, category, image, url, place, status, pos, plays, created_at").in("status", ["live", "soon"]).order("pos").limit(100);
  if (error) { console.error("[games]", error.message); return NextResponse.json({ error: "Could not load the games, try again" }, { status: 503 }); }
  return NextResponse.json({ games: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "games-play", 20); if (lim) return lim; }
  const { id } = await req.json().catch(() => ({})) as { id?: unknown };
  if (!isGameId(id)) return NextResponse.json({ error: "Unknown game" }, { status: 400 });
  if (await rateHit(`game:${id}:${getIp(req)}`, 1, 30 * 60_000)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (createAdminClient() as any).rpc("game_play", { p_game: id });
    if (error) console.error("[games]", error.message);
  }
  return NextResponse.json({ ok: true });
}
