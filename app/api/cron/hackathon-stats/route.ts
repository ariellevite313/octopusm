/**
 * GET /api/cron/hackathon-stats, toutes les 5 minutes pendant le hackathon.
 * Recalcule les chiffres du classement (voir lib/hackathon/refresh.ts). Sécurisé par CRON_SECRET (bearer).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { hackathonPhase } from "@/lib/hackathon/config";
import { refreshAll } from "@/lib/hackathon/refresh";
import { cronDenied } from "@/lib/auth/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  if (hackathonPhase() === "soon") return NextResponse.json({ skipped: "not started" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return NextResponse.json(await refreshAll(createAdminClient() as any));
}
