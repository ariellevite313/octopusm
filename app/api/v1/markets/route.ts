/**
 * GET /api/v1/markets?status=active|closed|resolved&limit=50   (en-tête x-om-key)
 * Les marchés de prédiction d'OM (pools, mises en USDC sur Solana).
 */
import { pErr, pJson, pOk, pdb, requirePartner } from "@/lib/v1/partner";
import { publicMarket } from "@/lib/v1/markets";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request) {
  const a = await requirePartner(req, 240);
  if ("error" in a) return a.error;
  const u = new URL(req.url);
  const status = u.searchParams.get("status") ?? "active";
  if (!["active", "closed", "resolved"].includes(status)) return pErr("status must be active, closed or resolved", 400);
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get("limit") ?? 50) || 50));
  const { data } = await pdb().from("mutuel_markets").select("id, slug, title, description, cover_image_src, options, category, status, bet_token, betting_closes_at, total_pool_usdc, bet_count, winning_option_id, created_at")
    .eq("status", status).order("created_at", { ascending: false }).limit(limit);
  return pJson({ markets: (data ?? []).map(publicMarket) });
}
