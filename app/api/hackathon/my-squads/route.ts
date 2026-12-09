/** GET /api/hackathon/my-squads : les squads du wallet connecté (onglets du fil). Sans session : liste vide. */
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
    return NextResponse.json({ squads: await loadMySquads(createAdminClient() as any, w) });
  } catch (e) {
    console.error("[hackathon/my-squads]", e);
    return NextResponse.json({ squads: [] });
  }
}
