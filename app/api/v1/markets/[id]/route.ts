/** GET /api/v1/markets/{id}   (en-tête x-om-key) : un marché de prédiction. */
import { pErr, pJson, pOk, pdb, requirePartner } from "@/lib/v1/partner";
import { publicMarket } from "@/lib/v1/markets";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requirePartner(req, 240);
  if ("error" in a) return a.error;
  const { id } = await params;
  const col = /^[0-9a-f-]{36}$/i.test(id) ? "id" : "slug";
  const { data } = await pdb().from("mutuel_markets").select("id, slug, title, description, cover_image_src, options, category, status, bet_token, betting_closes_at, total_pool_usdc, bet_count, winning_option_id, created_at").eq(col, id).maybeSingle();
  if (!data || !["active", "closed", "resolved"].includes(data.status)) return pErr("Market not found", 404);
  return pJson({ market: publicMarket(data) });
}
