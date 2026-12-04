/**
 * POST /api/v1/swap/tx { taker, inputMint, outputMint, amount, slippageBps?, priority? }   (en-tête x-om-key)
 * Transaction de swap non signée (versionnée, base64) pour le wallet « taker ». L'utilisateur la signe dans l'app
 * du partenaire, puis l'app l'envoie (par /api/v1/swap/send ou son propre RPC). OM ne signe jamais.
 * La part du partenaire (40 % des frais OM) part vers son wallet dans la même transaction.
 */
import { checkSwapInput } from "@/lib/swap/core";
import { swapTransaction, SwapError } from "@/lib/swap/jupiter";
import { feeBpsFor } from "@/lib/swap/server";
import { SOL_ADDR, pErr, pJson, pOk, pdb, requirePartner } from "@/lib/v1/partner";
import { partnerRef } from "@/lib/v1/partner-swap";
import { feeMintFor } from "@/lib/swap/core";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export async function OPTIONS() { return pOk(); }

export async function POST(req: Request) {
  const a = await requirePartner(req, 120);
  if ("error" in a) return a.error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const taker = String(b.taker ?? "");
  if (!SOL_ADDR.test(taker)) return pErr("taker must be the user's Solana address", 400);
  const c = checkSwapInput({ ...b, mev: false });
  if (!c.ok) return pErr(c.error, 400);
  try {
    const ref = taker === a.partner.payout_wallet ? null : await partnerRef(a.partner.payout_wallet, c.v.inputMint, c.v.outputMint);
    const fee = await feeBpsFor(c.v.inputMint, c.v.outputMint, true);
    const r = await swapTransaction(c.v, fee, taker, ref);
    const { data } = await pdb().from("partner_swaps").insert({
      partner_id: a.partner.id, taker, input_mint: c.v.inputMint, output_mint: c.v.outputMint, amount: c.v.amount,
      fee_mint: feeMintFor(c.v.inputMint, c.v.outputMint), partner_bps: r.refBps ?? 0,
    }).select("id").single();
    return pJson({ swap_id: data?.id ?? null, ...r, fee_bps: fee, partner_bps: r.refBps ?? 0 });
  } catch (e) {
    if (e instanceof SwapError) return pErr(e.message, e.status);
    console.error("[v1/swap/tx]", e instanceof Error ? e.message : e);
    return pErr("Could not build the swap", 500);
  }
}
