/** GET /api/v1/nft/listings?collection=&sort=new|low|high&limit=   (en-tête x-om-key) : NFT Solana en vente sur OM. */
import { GET as listings } from "@/app/api/nft/listings/route";
import { forward } from "@/lib/v1/forward";
import { pJson, pErr, pOk, requirePartner } from "@/lib/v1/partner";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request) {
  const a = await requirePartner(req, 240);
  if ("error" in a) return a.error;
  const q = new URL(req.url).searchParams;
  q.delete("seller");
  const r = await forward(listings as never, `/api/nft/listings?${q}`);
  if (r.status >= 400) return pErr(String(r.data.error ?? "Could not load listings"), r.status);
  const items = ((r.data.items ?? []) as Record<string, unknown>[]).map(({ liked: _l, ...x }) => ({ ...x, url: `https://omdot.fun/nft/${x.mint}` }));
  return pJson({ items });
}
