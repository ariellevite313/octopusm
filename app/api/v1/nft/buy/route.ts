/**
 * POST /api/v1/nft/buy { listing_id, buyer }   (en-tête x-om-key)
 * Transaction d'achat non signée (legacy, base64). L'acheteur la signe dans l'app, puis l'app appelle /api/v1/nft/submit.
 * L'app reçoit 40 % des frais d'OM (1 %) de la vente, dans la même transaction.
 */
import { POST as buy } from "@/app/api/nft/buy/route";
import { forward } from "@/lib/v1/forward";
import { runAsAgent } from "@/lib/social/session";
import { runAsPartner } from "@/lib/v1/partner-context";
import { SOL_ADDR, pErr, pJson, pOk, requirePartner } from "@/lib/v1/partner";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function POST(req: Request) {
  const a = await requirePartner(req, 60);
  if ("error" in a) return a.error;
  const b = (await req.json().catch(() => ({}))) as { listing_id?: string; buyer?: string };
  if (!b.buyer || !SOL_ADDR.test(b.buyer)) return pErr("buyer must be a Solana address", 400);
  if (!b.listing_id || !/^[0-9a-f-]{36}$/i.test(b.listing_id)) return pErr("listing_id is required", 400);
  const r = await runAsPartner({ id: a.partner.id, payout: a.partner.payout_wallet }, () => runAsAgent(b.buyer!, () =>
    forward(buy as never, "/api/nft/buy", { method: "POST", headers: { "Content-Type": "application/json", "x-real-ip": `partner-${a.partner.id}` }, body: JSON.stringify({ listingId: b.listing_id }) })));
  if (r.status >= 400) return pErr(String(r.data.error ?? "Could not prepare the purchase"), r.status);
  return pJson({ id: r.data.id, tx: r.data.tx, next: "Sign tx with the buyer wallet, then POST /api/v1/nft/submit { id, buyer, tx }" });
}
