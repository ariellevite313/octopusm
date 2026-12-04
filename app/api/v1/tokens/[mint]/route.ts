/** GET /api/v1/tokens/{mint}   (en-tête x-om-key) : un token Solana (pool le plus liquide) avec le suivi des wallets d'OM. */
import { tokenSnapshot } from "@/lib/agent-wallet/rules";
import { pErr, pJson, pOk, requirePartner, SOL_ADDR } from "@/lib/v1/partner";
import { publicToken } from "@/lib/v1/tokens";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const a = await requirePartner(req, 120);
  if ("error" in a) return a.error;
  const { mint } = await params;
  if (!SOL_ADDR.test(mint)) return pErr("Invalid mint", 400);
  const t = await tokenSnapshot(mint).catch(() => null);
  if (!t) return pErr("Token not found", 404);
  return pJson({ token: publicToken(t) });
}
