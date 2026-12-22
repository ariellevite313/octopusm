import { NextResponse } from "next/server";
import { awardShareOmero } from "@/lib/social/share-rewards";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { approvePayment } from "@/lib/market/approve-payment";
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

  if (status === "rejected") {
    // Seulement depuis « en attente » (pas de retour sur une décision)
    const { data: changed, error } = await admin.from("payments")
      .update({ status, reviewed_at: new Date().toISOString(), reviewed_by_wallet: adminWallet })
      .eq("id", String(paymentId)).eq("status", "pending").select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!changed?.length) return NextResponse.json({ error: "Payment already reviewed" }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  const r = await approvePayment(admin, payment, adminWallet);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  if (r.created === "prediction") {
    // Award OCTO after admin approval (not at placement, anti-fraud)
    awardOcto(payment.user_wallet, octoForBet(Number(payment.amount_usdc) || 0, payment.token ?? "usdc"), "bet", "Prediction approved").catch(() => {});
    // Pari venu d'un post du fil : 200 OMERO à l'auteur du post
    await awardShareOmero(payment.market_id, payment.user_wallet);
  }

  return NextResponse.json({ ok: true });
}
