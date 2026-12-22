import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { awardOcto } from "@/lib/octo";

const OCTO_PER_BET = 5;

/**
 * GET  /api/admin/updown/bets , list pending updown bets
 * POST /api/admin/updown/bets , approve or reject a bet
 */

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const admin = createAdminClient() as any;
  const { data, error } = await admin
    .from("updown_bets")
    .select("*, updown_markets(symbol, duration_min, strike_price, closes_at, status)")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  let _body: { bet_id: string; action: "approve" | "reject" };
  try { _body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  const { bet_id, action } = _body;
  if (!bet_id || !["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "Missing bet_id or action" }, { status: 400 });
  }

  const admin = createAdminClient() as any;

  // Fetch bet
  const { data: bet, error: betErr } = await admin
    .from("updown_bets")
    .select("*, updown_markets(status)")
    .eq("id", bet_id)
    .single();

  if (betErr || !bet) return NextResponse.json({ error: "Bet not found" }, { status: 404 });
  if (bet.status !== "pending") {
    return NextResponse.json({ error: `Bet already ${bet.status}` }, { status: 409 });
  }

  if (action === "reject") {
    await admin.from("updown_bets").update({ status: "rejected" }).eq("id", bet_id).eq("status", "pending");
    // BUG-UD-4 FIX: pool n'est plus incrémenté à la soumission → pas de décrémentation ici
    return NextResponse.json({ ok: true, action: "rejected" });
  }

  // Round déjà terminé : la mise ne peut plus entrer dans le pool, elle est rendue dans le solde
  if (bet.updown_markets?.status !== "open") {
    const { data: back, error } = await admin.from("updown_bets").update({ status: "refunded", payout: Number(bet.amount) })
      .eq("id", bet_id).eq("status", "pending").select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!back?.length) return NextResponse.json({ error: "Bet already processed" }, { status: 409 });
    return NextResponse.json({ ok: true, action: "refunded" });
  }

  // La mise change d'état d'abord (un seul clic passe), puis le pool augmente
  const { data: locked, error: updateErr } = await admin.from("updown_bets").update({ status: "approved" })
    .eq("id", bet_id).eq("status", "pending").select("id");
  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });
  if (!locked?.length) return NextResponse.json({ error: "Bet already processed" }, { status: 409 });
  const { error: poolErr } = await admin.rpc("increment_updown_pool", {
    p_market_id: bet.market_id,
    p_column:    bet.direction === "up" ? "pool_up" : "pool_down",
    p_amount:    Number(bet.amount),
  });
  if (poolErr) console.error("[admin/updown/bets] increment_updown_pool error:", poolErr.message); // total affiché seulement

  // Award OCTO to bettor (updates both octo_transactions and leaderboard_octo)
  awardOcto(bet.wallet_address, OCTO_PER_BET, "bet").catch(() => {});

  return NextResponse.json({ ok: true, action: "approved" });
}
