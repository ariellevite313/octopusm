import { serverError } from "@/lib/api-error";
import { rateHit } from "@/lib/rate-limit";
import { isBanned } from "@/lib/moderation";
import { paidBefore } from "@/lib/payments/paid-at";
import { creditRefund } from "@/lib/payments/refund-credit";
import { claimPayment, releasePayment } from "@/lib/payments/used";
import { NextResponse } from "next/server";
import { recordAttribution } from "@/lib/social/share-rewards";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { ARC_BETS_ADDRESS } from "@/lib/arc-bets";
import { verifyArcTransfer } from "@/lib/arc-verify";
import { checkSolanaTransfer } from "@/lib/solana/verify-transfer";
import { computeReward, MAX_STAKE_USDC, MIN_STAKE_CLT, MIN_STAKE_USDC } from "@/lib/market/betting";

/**
 * POST /api/markets/predict
 * Called by betting.ts after on-chain transfer succeeds.
 * Inserts a pending payment row using the admin client (bypasses RLS).
 * wallet_address is verified against the authenticated session (C-01 fix).
 */
export async function POST(req: Request) {
  // C-01 fix: verify authenticated session before accepting any body data
  const supabase = await createClient();
  const { data: { user } } = await (supabase as any).auth.getUser();
  const sessionWallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!sessionWallet) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  if (await isBanned(sessionWallet, true)) return NextResponse.json({ error: "This account is suspended" }, { status: 403 });
  if (!(await rateHit(`bet:${sessionWallet}`, 30, 600_000))) return NextResponse.json({ error: "Too many bets, slow down" }, { status: 429 });

  let body: {
    payment_request_id: string;
    payment_reference:  string;
    title:              string;
    subtitle:           string;
    category_label:     string;
    market_id:          string;
    selection_id:       string;
    selection_label:    string;
    amount_usdc:        number;
    reserve_fee_usdc:   number;
    total_paid_usdc:    number;
    token:              string;
    chain?:             string;
    tx_signature?:      string;
    wallet_address:     string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    !body.market_id || !body.selection_id || !body.wallet_address ||
    !body.payment_reference || body.amount_usdc === undefined
  ) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const isArc = body.chain === "arc";


  // Montants : finis, positifs, cohérents entre eux (le client ne décide pas de la mise créditée)
  const nums = [body.amount_usdc, body.reserve_fee_usdc ?? 0, body.total_paid_usdc];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n)) || body.amount_usdc <= 0 || (body.reserve_fee_usdc ?? 0) < 0 || body.total_paid_usdc <= 0 || body.total_paid_usdc > 1e9) {
    return NextResponse.json({ error: "Invalid amounts" }, { status: 400 });
  }
  if (Math.abs(body.amount_usdc + (body.reserve_fee_usdc ?? 0) - body.total_paid_usdc) > 1e-6) {
    return NextResponse.json({ error: "Amounts do not add up" }, { status: 400 });
  }
  if (!body.tx_signature) return NextResponse.json({ error: "tx_signature is required" }, { status: 400 });
  if (isArc) body.tx_signature = body.tx_signature.toLowerCase(); // un même hash ne s'enregistre qu'une fois, quelle que soit la casse

  // C-01 fix: wallet in body must match authenticated session (adresses EVM : insensible à la casse)
  const sameWallet = isArc
    ? body.wallet_address.toLowerCase() === sessionWallet.toLowerCase()
    : body.wallet_address === sessionWallet;
  if (!sameWallet) {
    return NextResponse.json({ error: "Wallet mismatch" }, { status: 403 });
  }

  let closed = false, closesAt: number | null = null;
  // Le marché doit exister, être ouvert et non résolu ; l'option doit lui appartenir.
  // La mise est bornée et les frais (1 %) sont recalculés ici : le client ne choisit ni l'un ni l'autre.
  {
    const adminCheck = createAdminClient() as any;
    const { data: m } = await adminCheck.from("prediction_markets").select("options, is_resolved, is_active, event_start_at").eq("id", body.market_id).maybeSingle();
    if (!m) return NextResponse.json({ error: "Market not found" }, { status: 404 });
    closed = !!m.is_resolved || m.is_active === false;
    closesAt = m.event_start_at ? new Date(m.event_start_at).getTime() : null;
    const opts = (typeof m.options === "string" ? JSON.parse(m.options) : m.options) ?? [];
    if (!opts.some((o: { id: string }) => o.id === body.selection_id)) return NextResponse.json({ error: "Invalid selection" }, { status: 400 });
    if (typeof body.amount_usdc !== "number" || !Number.isFinite(body.amount_usdc)) return NextResponse.json({ error: "Invalid amounts" }, { status: 400 });
    const isClt = body.token === "clawdtrust";
    if (!isClt && (body.amount_usdc < MIN_STAKE_USDC || body.amount_usdc > MAX_STAKE_USDC)) return NextResponse.json({ error: `Stake must be between ${MIN_STAKE_USDC} and ${MAX_STAKE_USDC} USDC` }, { status: 400 });
    if (isClt && body.amount_usdc < MIN_STAKE_CLT) return NextResponse.json({ error: "Amount below minimum stake" }, { status: 400 });
    const { reserveFee, totalCharged } = computeReward(body.amount_usdc, 1);
    body.reserve_fee_usdc = reserveFee;
    if (typeof body.total_paid_usdc !== "number" || body.total_paid_usdc + 1e-6 < totalCharged) return NextResponse.json({ error: "Amounts do not add up" }, { status: 400 });
    body.total_paid_usdc = totalCharged;
  }

  // Arc : seulement en USDC, et la transaction doit réellement avoir payé l'adresse des paris
  if (isArc) {
    if (body.token !== "usdc") {
      return NextResponse.json({ error: "Arc bets use USDC only" }, { status: 400 });
    }
    if (!body.tx_signature || !/^0x[0-9a-fA-F]{64}$/.test(body.tx_signature)) {
      return NextResponse.json({ error: "Invalid Arc transaction hash" }, { status: 400 });
    }
    const v = await verifyArcTransfer({ hash: body.tx_signature, from: body.wallet_address, minUsdc: Number(body.total_paid_usdc) });
    if (v === "mismatch") {
      return NextResponse.json({ error: "Transaction does not match this bet" }, { status: 400 });
    }
    if (v === "unverified") return NextResponse.json({ error: "Could not confirm the transaction yet, retry in a few seconds" }, { status: 503 });
  } else {
    if (body.token !== "usdc" && body.token !== "clawdtrust") return NextResponse.json({ error: "Unsupported token" }, { status: 400 });
    const v = await checkSolanaTransfer(body.tx_signature, body.token, Number(body.total_paid_usdc), sessionWallet);
    if (v === "mismatch") {
      return NextResponse.json({ error: "Transaction does not match this bet" }, { status: 400 });
    }
    if (v === "unverified") return NextResponse.json({ error: "Could not confirm the transaction yet, retry in a few seconds" }, { status: 503 });
  }

  const admin = createAdminClient() as any;

  // Le paiement est vérifié : si le marché ne prend plus de mises, l'argent est rendu dans le solde
  if (!closed && closesAt !== null) {
    const inTime = await paidBefore(body.tx_signature!, closesAt);
    if (inTime === null) return NextResponse.json({ error: "Could not confirm the transaction yet, retry in a few seconds" }, { status: 503 });
    closed = !inTime;
  }
  if (closed) {
    if (!(await claimPayment(body.tx_signature!, "refund", body.wallet_address))) return NextResponse.json({ error: "This transaction has already been used" }, { status: 409 });
    if (!(await creditRefund(admin, { tx: body.tx_signature!, wallet: sessionWallet, token: body.token, amount: body.total_paid_usdc, reason: `prediction closed ${body.market_id}` }))) {
      await releasePayment(body.tx_signature!);
      return NextResponse.json({ error: "Could not record right now, retry" }, { status: 503 });
    }
    return NextResponse.json({ ok: true, refunded: true });
  }

  // Une transaction ne paie qu'une seule chose, tous flux confondus
  if (!(await claimPayment(body.tx_signature!, "prediction", body.wallet_address))) {
    return NextResponse.json({ error: "This transaction has already been used" }, { status: 409 });
  }
  const { error } = await admin.from("payments").insert({
    id:                 crypto.randomUUID(),
    payment_request_id: body.payment_request_id,
    payment_reference:  body.payment_reference,
    flow:               "prediction",
    title:              body.title,
    subtitle:           body.subtitle,
    category_label:     body.category_label,
    market_id:          body.market_id,
    selection_id:       body.selection_id,
    selection_label:    body.selection_label,
    user_wallet:        body.wallet_address,
    recipient_wallet:   isArc ? ARC_BETS_ADDRESS : (process.env.NEXT_PUBLIC_TREASURY_ADDRESS ?? "EsR6usyjCzhgL6dZFqHRsw6pDh7CgvfHtkQzCybJMuCZ"),
    amount_usdc:        body.amount_usdc,
    reserve_fee_usdc:   body.reserve_fee_usdc,
    total_paid_usdc:    body.total_paid_usdc,
    token:              body.token,
    status:             "pending",
    tx_signature:       body.tx_signature ?? null,
  });

  if (error) {
    if (error.code !== "23505") await releasePayment(body.tx_signature!);
    if (error.code === "23505") {
      return NextResponse.json({ error: "Transaction already submitted" }, { status: 409 });
    }
    return serverError("markets/predict", error);
  }

  // Pari venu d'un post du fil : attribué à son auteur (récompense de partage)
  await recordAttribution((body as { share_post_id?: unknown }).share_post_id, body.wallet_address, "prediction", body.market_id);

  return NextResponse.json({ ok: true });
}
