/**
 * POST /api/v1/launch/{id}/submit
 * Body: { wallet, step: "a" | "b", signed_tx_base64 }
 * Broadcasts the signed transaction and waits (up to ~25s) for confirmation.
 *   step "a" → mint + metadata + platform fee (relayed as-is)
 *   step "b" → Meteora DBC pool; the server adds the mint signature and broadcasts
 */
import { POST as sendTx } from "@/app/api/launchpad/[id]/send-tx/route";
import { POST as cosignSend } from "@/app/api/launchpad/[id]/cosign-send/route";
import { BASE58_RE, callJson, lErr, lJson, lOk, waitConfirmed } from "@/lib/v1/launch";
import { LAMPORTS_PER_SOL, SystemProgram, Transaction } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { pdb } from "@/lib/v1/partner";

type P = { params: Promise<{ id: string }> };
export async function OPTIONS() { return lOk(); }
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: P) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { wallet?: string; step?: string; signed_tx_base64?: string };
  if (!b.wallet || !BASE58_RE.test(b.wallet)) return lErr("wallet must be a valid Solana address", 400);
  if (b.step !== "a" && b.step !== "b" && b.step !== "partner_fee") return lErr('step must be "a", "b" or "partner_fee"', 400);
  if (!b.signed_tx_base64) return lErr("signed_tx_base64 is required", 400);
  if (b.step === "partner_fee") return partnerFee(id, b.wallet, b.signed_tx_base64);

  const r = await callJson((b.step === "a" ? sendTx : cosignSend) as never, id, {
    signedTransactionBase64: b.signed_tx_base64, walletAddress: b.wallet,
  });
  const sig = r.data.signature as string | undefined;
  if (r.status >= 400 || !sig) return lErr(String(r.data.error ?? "Broadcast failed"), r.status >= 400 ? r.status : 502);

  const status = await waitConfirmed(sig);
  if (status === "failed") return lErr("Transaction failed on-chain — call POST /api/v1/launch/{id} and retry", 422, { signature: sig });
  return lJson({ signature: sig, status });
}

/** Frais du partenaire : seulement un virement de SOL du créateur vers le wallet du partenaire, du montant prévu. */
async function partnerFee(id: string, wallet: string, signed: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return lErr("Invalid token id", 400);
  const { data: pl } = await pdb().from("partner_launches").select("partner_id, partner_fee_sol, fee_signature").eq("token_id", id).maybeSingle();
  if (!pl || !(Number(pl.partner_fee_sol) > 0)) return lErr("No partner fee for this launch", 404);
  if (pl.fee_signature) return lJson({ signature: pl.fee_signature, status: "confirmed" });
  const { data: p } = await pdb().from("partners").select("payout_wallet").eq("id", pl.partner_id).maybeSingle();
  let tx: Transaction;
  try { tx = Transaction.from(Buffer.from(signed, "base64")); } catch { return lErr("Invalid transaction", 400); }
  const ix = tx.instructions;
  const ok = ix.length === 1 && ix[0].programId.equals(SystemProgram.programId) && tx.feePayer?.toBase58() === wallet
    && ix[0].data.readUInt32LE(0) === 2 && ix[0].keys[0]?.pubkey.toBase58() === wallet && ix[0].keys[1]?.pubkey.toBase58() === p?.payout_wallet
    && Number(ix[0].data.readBigUInt64LE(4)) === Math.round(Number(pl.partner_fee_sol) * LAMPORTS_PER_SOL);
  if (!ok) return lErr("This is not the partner fee transaction of this launch", 400);
  let sig: string;
  try { sig = await solanaConnection().sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 }); }
  catch { return lErr("Broadcast failed (balance too low?)", 400); }
  const status = await waitConfirmed(sig);
  if (status !== "failed") await pdb().from("partner_launches").update({ fee_signature: sig }).eq("token_id", id);
  return lJson({ signature: sig, status });
}
