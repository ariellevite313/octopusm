/**
 * GET /api/v1/swap/quote?inputMint&outputMint&amount&slippageBps[&taker]   (en-tête x-om-key)
 * Prix d'un swap Solana par OM (routage Jupiter), avec les frais et la part du partenaire (40 % des frais OM).
 */
import { checkSwapInput } from "@/lib/swap/core";
import { swapQuote, SwapError } from "@/lib/swap/jupiter";
import { feeBpsFor } from "@/lib/swap/server";
import { pErr, pJson, pOk, requirePartner } from "@/lib/v1/partner";
import { partnerRef } from "@/lib/v1/partner-swap";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request) {
  const a = await requirePartner(req, 240);
  if ("error" in a) return a.error;
  const q = Object.fromEntries(new URL(req.url).searchParams);
  const c = checkSwapInput({ ...q, slippageBps: q.slippageBps ? Number(q.slippageBps) : 100 });
  if (!c.ok) return pErr(c.error, 400);
  try {
    const ref = await partnerRef(a.partner.payout_wallet, c.v.inputMint, c.v.outputMint);
    const fee = await feeBpsFor(c.v.inputMint, c.v.outputMint, true);
    const r = await swapQuote(c.v, fee, q.taker && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q.taker) ? q.taker : undefined, ref);
    return pJson({ ...r, fee_bps: fee, partner_bps: r.refBps ?? 0, partner_wallet: r.refBps ? a.partner.payout_wallet : null });
  } catch (e) {
    if (e instanceof SwapError) return pErr(e.message, e.status);
    return pErr("Could not get a quote right now", 502);
  }
}
