/**
 * GET  /api/games          : parties lancées depuis OM, par jeu
 * POST /api/games { id }   : une partie lancée (comptée une fois par jeu et par connexion toutes les 30 minutes)
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { isGame } from "@/lib/games";
import { rateHit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { getIp } from "@/lib/v1/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "games", 60); if (lim) return lim; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient() as any).from("game_plays").select("game, plays");
  if (error) console.error("[games]", error.message);
  const plays = Object.fromEntries(((data ?? []) as { game: string; plays: number }[]).filter((r) => isGame(r.game)).map((r) => [r.game, Number(r.plays)]));
  return NextResponse.json({ plays }, { headers: { "Cache-Control": error ? "no-store" : "public, max-age=60" } });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "games-play", 20); if (lim) return lim; }
  const { id } = await req.json().catch(() => ({})) as { id?: unknown };
  if (!isGame(id)) return NextResponse.json({ error: "Unknown game" }, { status: 400 });
  if (await rateHit(`game:${id}:${getIp(req)}`, 1, 30 * 60_000)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (createAdminClient() as any).rpc("game_play", { p_game: id });
    if (error) console.error("[games]", error.message);
  }
  return NextResponse.json({ ok: true });
}
