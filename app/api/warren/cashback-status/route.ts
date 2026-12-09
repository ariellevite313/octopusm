/** GET /api/warren/cashback-status : le cashback $WARREN est-il lancé (wallet cashback configuré sur le serveur) ? */
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ active: !!process.env.WARREN_CASHBACK_SECRET }, { headers: { "Cache-Control": "public, max-age=300" } });
}
