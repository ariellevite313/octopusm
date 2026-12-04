/**
 * POST /api/v1/markets/{id}/predict { wallet, option_id, amount_usdc }   (en-tête x-om-key)
 * Transaction non signée : USDC du wallet vers OM, avec la note de la prédiction. L'utilisateur la signe et l'envoie
 * dans l'app, puis l'app appelle /confirm avec la signature. Minimum 2 USDC.
 * Les mises venues d'une app comptent pour elle : 40 % de la commission d'OM sur ces mises à la résolution.
 */
import { ComputeBudgetProgram, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { SOL_ADDR, pErr, pJson, pOk, pdb, requirePartner } from "@/lib/v1/partner";
import { solanaConnection } from "@/lib/solana/rpc";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }
const USDC = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const TREASURY = new PublicKey(process.env.NEXT_PUBLIC_TREASURY_ADDRESS ?? "EsR6usyjCzhgL6dZFqHRsw6pDh7CgvfHtkQzCybJMuCZ");

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requirePartner(req, 60);
  if ("error" in a) return a.error;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { wallet?: string; option_id?: string; amount_usdc?: number };
  const wallet = String(b.wallet ?? "");
  if (!SOL_ADDR.test(wallet)) return pErr("wallet must be a Solana address", 400);
  const amount = Number(b.amount_usdc);
  if (!Number.isFinite(amount) || amount < 2 || amount > 1_000_000) return pErr("amount_usdc must be between 2 and 1,000,000", 400);
  const { data: m } = await pdb().from("mutuel_markets").select("id, status, betting_closes_at, options, bet_token").eq("id", /^[0-9a-f-]{36}$/i.test(id) ? id : "00000000-0000-0000-0000-000000000000").maybeSingle();
  if (!m) return pErr("Market not found", 404);
  if (m.status !== "active" || (m.betting_closes_at && Date.parse(m.betting_closes_at) < Date.now())) return pErr("Market is not accepting predictions", 400);
  if (m.bet_token && m.bet_token !== "usdc") return pErr("This market does not take USDC", 400);
  const options = (typeof m.options === "string" ? JSON.parse(m.options) : m.options ?? []) as { id: string }[];
  if (!options.some((o) => o.id === b.option_id)) return pErr("Invalid option_id", 400);

  const reference = `POOL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const memo = ["om?v=1", "kind=pool_prediction", `ref=${reference}`, `marketId=${m.id}`, `optionId=${b.option_id}`, "token=usdc", `wallet=${wallet}`].join("&");
  const me = new PublicKey(wallet);
  const conn = solanaConnection();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const toAta = getAssociatedTokenAddressSync(USDC, TREASURY, true);
  const tx = new Transaction({ feePayer: me, blockhash, lastValidBlockHeight }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
    createAssociatedTokenAccountIdempotentInstruction(me, toAta, TREASURY, USDC),
    new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: me, isSigner: true, isWritable: false }], data: Buffer.from(memo) }),
    createTransferCheckedInstruction(getAssociatedTokenAddressSync(USDC, me, true), USDC, toAta, me, BigInt(Math.round(amount * 1e6)), 6),
  );
  // L'app partenaire est notée pour cette mise (la première app gagne si la personne revient par une autre)
  await pdb().from("partner_bets").upsert({ market_id: m.id, bettor: wallet, partner_id: a.partner.id }, { onConflict: "market_id,bettor", ignoreDuplicates: true }).then(() => {}, () => {});
  return pJson({ tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), reference, next: `POST /api/v1/markets/${m.id}/confirm { wallet, option_id, amount_usdc, reference, signature }` });
}
