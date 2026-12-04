/** GET /api/v1/nft/item/{mint}   (en-tête x-om-key) : un NFT (infos, vente en cours, offres, ventes passées). */
import { GET as item } from "@/app/api/nft/item/[mint]/route";
import { forward } from "@/lib/v1/forward";
import { pErr, pJson, pOk, requirePartner, SOL_ADDR } from "@/lib/v1/partner";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const a = await requirePartner(req, 240);
  if ("error" in a) return a.error;
  const { mint } = await params;
  if (!SOL_ADDR.test(mint)) return pErr("Invalid mint", 400);
  const r = await forward(item as never, `/api/nft/item/${mint}`, undefined, { params: Promise.resolve({ mint }) });
  if (r.status >= 400) return pErr(String(r.data.error ?? "NFT not found"), r.status);
  return pJson({ ...r.data, url: `https://omdot.fun/nft/${mint}` });
}
