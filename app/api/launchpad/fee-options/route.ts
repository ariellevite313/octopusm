/** GET /api/launchpad/fee-options, niveaux de frais et offres (max supply) Solana disponibles à la création. */
import { NextResponse } from "next/server";
import { lowFeeTierEnabled } from "@/lib/solana/dbc";
import { launchFees } from "@/lib/solana/config-fees";
import { parseSupplyConfigs, suppliesFor } from "@/lib/launch-supply";

export const dynamic = "force-dynamic";

export async function GET() {
  const c = parseSupplyConfigs(process.env.DBC_SUPPLY_CONFIGS);
  return NextResponse.json({ low: lowFeeTierEnabled(), fees: await launchFees(), supplies: { standard: suppliesFor(c, "standard"), low: suppliesFor(c, "low") } }, { headers: { "Cache-Control": "public, s-maxage=60" } });
}
