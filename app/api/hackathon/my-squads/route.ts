/** GET /api/hackathon/my-squads : les squads du wallet connecté (token et hackathon, onglets du fil). Sans session : liste vide. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { loadMySquads } from "@/lib/hackathon/my-squads";

export const dynamic = "force-dynamic";

export async function GET() {
  const w = await getWalletAddress().catch(() => null);
  if (!w) return NextResponse.json({ squads: [] });
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAdminClient() as any;
    const [hack, mine] = await Promise.all([
      loadMySquads(db, w).catch(() => []),
      // Squads autour d'un token dont je suis membre
      db.from("squad_members").select("squad_id").eq("wallet", w).limit(30).then((r: { data: { squad_id: string }[] | null }) => r.data ?? [], () => []),
    ]);
    let tokens: { id: string; name: string; logo: string | null; kind: "token" }[] = [];
    if (mine.length) {
      const { data } = await db.from("squads").select("id, name, logo_url, hidden").in("id", mine.map((m: { squad_id: string }) => m.squad_id));
      tokens = ((data ?? []) as { id: string; name: string; logo_url: string | null; hidden: boolean }[]).filter((q) => !q.hidden).map((q) => ({ id: q.id, name: q.name, logo: q.logo_url, kind: "token" as const }));
    }
    return NextResponse.json({ squads: [...tokens, ...hack.map((h) => ({ ...h, kind: "hackathon" as const }))] });
  } catch (e) {
    console.error("[hackathon/my-squads]", e);
    return NextResponse.json({ squads: [] });
  }
}
