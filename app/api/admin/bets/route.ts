import { NextResponse } from "next/server";
import { awardShareOmero } from "@/lib/social/share-rewards";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { approvePayment } from "@/lib/market/approve-payment";


export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  let _body: { paymentId: string; action: string };
  try { _body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  const { paymentId, action } = _body;

  if (!paymentId || !["approve", "reject"].includes(action))
    return NextResponse.json({ error: "paymentId and action required" }, { status: 400 });

  const admin = createAdminClient() as any;

  // Fetch payment
  const { data: payment, error: fetchErr } = await admin
    .from("payments")
    .select("*")
    .eq("id", paymentId)
    .eq("status", "pending")
    .single();

  if (fetchErr || !payment)
    return NextResponse.json({ error: "Payment not found or already processed" }, { status: 404 });

  const now = new Date().toISOString();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const adminWallet = user?.app_metadata?.wallet_address ?? null;

  // ── REJECT ─────────────────────────────────────────────────────────────────
  if (action === "reject") {
    const { error } = await admin
      .from("payments")
      .update({ status: "rejected", reviewed_at: now, reviewed_by_wallet: adminWallet })
      .eq("id", paymentId)
      .eq("status", "pending");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // ── APPROVE ────────────────────────────────────────────────────────────────

  const r = await approvePayment(admin, payment, adminWallet);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  // Pari venu d'un post du fil : 200 OMERO à l'auteur du post
  if (r.created === "prediction") await awardShareOmero(payment.market_id, payment.user_wallet);

  return NextResponse.json({ ok: true, refunded: r.refunded ?? false });
}
