/** GET /api/cron/webhooks : envoie les webhooks des apps partenaires (à appeler chaque minute avec le secret cron). */
import { NextResponse } from "next/server";
import { cronDenied } from "@/lib/auth/cron";
import { deliverWebhooks } from "@/lib/v1/webhooks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  return NextResponse.json(await deliverWebhooks(100));
}
