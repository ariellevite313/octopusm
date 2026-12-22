/** GET /api/hackathon/leaderboard : classement et cagnotte en direct (public). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { refreshIfStale } from "@/lib/hackathon/refresh";
import { loadBoard } from "@/lib/hackathon/leaderboard";

// Pas de cache long : un projet retiré par l'admin doit disparaître du classement et du défilement tout de suite
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAdminClient() as any;
    const board = await loadBoard(db);
    refreshIfStale(db); // en arrière-plan : la prochaine lecture (30 s) aura les nouveaux chiffres
    return NextResponse.json(board, { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20" } });
  } catch (e) {
    console.error("[hackathon/leaderboard]", e);
    return NextResponse.json({ error: "Could not load the leaderboard" }, { status: 500 });
  }
}
