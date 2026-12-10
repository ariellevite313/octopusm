import { NextResponse } from "next/server";
import { awardShareOmero } from "@/lib/social/share-rewards";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { FEE_RATE, RESERVE_FEE_RATE, computeReward } from "@/lib/market/betting";
import { awardOcto, octoForBet } from "@/lib/octo";


async function handleManual(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  body: Record<string, unknown>
) {
  const { userWallet, title, amount, token, txSignature, flow } = body;
  if (!userWallet || !title || !amount || !token || !txSignature || !flow)
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });

  const paymentReference = `manual-${Date.now()}`;
  const id = `manual-${paymentReference}`;

  const { error } = await (supabase as any).from("payments").insert({
    id,
    payment_request_id: paymentReference,
    payment_reference: String(txSignature),
    flow,
    title: String(title),
    subtitle: "Manual confirmation",
    user_wallet: String(userWallet),
    recipient_wallet: String(userWallet),
    amount_usdc: Number(amount),
    reserve_fee_usdc: 0,
    total_paid_usdc: Number(amount),
    token,
    status: "approved",
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  let body: Record<string, unknown>;

  try { body = await req.json(); }

  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }


  const supabase = await createClient();
  // Écriture avec la clé serveur : les visiteurs n'ont plus de droit d'écriture sur les tables (migration 20270117)
  if (body.action === "manual") return handleManual(createAdminClient(), body);

  // approve / reject
  const { paymentId, status } = body;
  if (!paymentId || !["approved", "rejected"].includes(String(status)))
    return NextResponse.json({ error: "paymentId and status required" }, { status: 400 });

  const { data: { user } } = await supabase.auth.getUser();
  const adminWallet = user?.app_metadata?.wallet_address ?? null;

  const admin = createAdminClient() as any;

  // Fetch the payment first
  const { data: payment, error: fetchErr } = await admin
    .from("payments")
    .select("*")
    .eq("id", String(paymentId))
    .single();

  if (fetchErr || !payment)
    return NextResponse.json({ error: "Payment not found" }, { status: 404 });

  // Update payment status : seulement depuis « en attente » (pas de 2e approbation ni de retour d'un refus)
  const { data: changed, error } = await admin
    .from("payments")
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by_wallet: adminWallet })
    .eq("id", String(paymentId))
    .eq("status", "pending")
    .select("id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!changed?.length) return NextResponse.json({ error: "Payment already reviewed" }, { status: 409 });

  // If approving a prediction payment, create prediction_history row
  if (status === "approved" && payment.flow === "prediction" && payment.market_id && payment.selection_id) {
    const amount = Number(payment.amount_usdc) || 0;
    // We need the multiplier — try to fetch it from prediction_markets options
    const { data: market } = await admin
      .from("prediction_markets")
      .select("options")
      .eq("id", payment.market_id)
      .maybeSingle();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const options: any[] = market?.options ?? [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const option = options.find((o: any) => o.id === payment.selection_id);
    // Options are stored with "oddsMultiplier" (not "multiplier") — see admin/markets create action
    const multiplier = option?.oddsMultiplier ?? option?.multiplier ?? 2;

    const { reserveFee, totalCharged, grossReward, netReward } = computeReward(amount, multiplier);

    const alreadyExists = await admin
      .from("prediction_history")
      .select("id")
      .eq("payment_reference", payment.payment_reference)
      .maybeSingle();

    if (!alreadyExists.data) {
      const { error: histErr } = await admin.from("prediction_history").insert({
        id:                     crypto.randomUUID(),
        market_id:              payment.market_id,
        market_title:           payment.title ?? "",
        category_label:         payment.category_label ?? "",
        selection_id:           payment.selection_id,
        selection_label:        payment.selection_label ?? payment.subtitle ?? "",
        amount,
        reserve_fee:            reserveFee,
        total_charged:          totalCharged,
        claim_fee_rate:         FEE_RATE,
        payout_multiple:        multiplier,
        gross_reward:           grossReward,
        net_reward:             netReward,
        wallet_address:         payment.user_wallet,
        payment_reference:      payment.payment_reference,
        payment_request_id:     payment.payment_request_id,
        token:                  payment.token ?? "usdc",
        reported_at:            payment.created_at ?? new Date().toISOString(),
        // M4 fix: without this, result_status stays "pending_review" forever in the view
        admin_decision_status:  "approved",
      });

      if (histErr) {
        console.error("[payments] prediction_history insert:", histErr.message);
      } else {
        // Award OCTO after admin approval (not at placement — anti-fraud)
        awardOcto(payment.user_wallet, octoForBet(amount, payment.token ?? "usdc"), "bet", "Prediction approved").catch(() => {});
        // Pari venu d'un post du fil : 200 OMERO à l'auteur du post
        await awardShareOmero(payment.market_id, payment.user_wallet);
      }
    }
  }

  return NextResponse.json({ ok: true });
}
