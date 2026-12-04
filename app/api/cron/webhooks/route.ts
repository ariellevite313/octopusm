/** GET /api/cron/webhooks : envoie les webhooks des apps partenaires et fait le ménage des NFT en attente (à appeler chaque minute avec le secret cron). */
import { NextResponse } from "next/server";
import { cronDenied } from "@/lib/auth/cron";
import { deliverWebhooks } from "@/lib/v1/webhooks";
import { cleanupNftPending } from "@/lib/nft/server";

// Le ménage NFT ne tourne qu'une fois toutes les 10 minutes
let lastClean = 0;

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  const out = await deliverWebhooks(100);
  let cleaned = 0;
  if (Date.now() - lastClean > 600_000) { lastClean = Date.now(); cleaned = await cleanupNftPending().catch(() => 0); }
  return NextResponse.json({ ...out, cleaned });
}
