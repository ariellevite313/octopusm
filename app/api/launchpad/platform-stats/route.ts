/**
 * GET /api/launchpad/platform-stats
 *
 * Returns aggregated platform metrics:
 *  - totalVolume : cumulative volume across all tokens (sum of volume_total_usd)
 *  - volume24h   : total 24h volume across all active tokens
 *  - tokenCount  : total tokens (excl. pending/cancelled)
 *  - graduatedCount : tokens with status = 'graduated'
 */
import { serverError } from "@/lib/api-error";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any;

    const { data, error } = await admin
      .from("launchpad_tokens")
      .select("status, volume_total_usd, volume_24h_usd")
      .not("status", "in", "(pending,cancelled)");

    if (error) {
      return serverError("launchpad/platform-stats", error);
    }

    const rows = (data ?? []) as {
      status: string;
      volume_total_usd: number | null;
      volume_24h_usd: number | null;
    }[];

    const totalVolume    = rows.reduce((s, r) => s + (r.volume_total_usd ?? 0), 0);
    const volume24h      = rows.reduce((s, r) => s + (r.volume_24h_usd  ?? 0), 0);
    const tokenCount     = rows.length;
    const graduatedCount = rows.filter(r => r.status === "graduated").length;

    return NextResponse.json({ totalVolume, volume24h, tokenCount, graduatedCount });
  } catch (err) {
    console.error("[platform-stats] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
