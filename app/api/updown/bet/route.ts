import { serverError } from "@/lib/api-error";
import { rateHit } from "@/lib/rate-limit";
import { isBanned } from "@/lib/moderation";
import { claimPayment, releasePayment } from "@/lib/payments/used";
import { paidBefore } from "@/lib/payments/paid-at";
import { betsCloseAt, isPausedDuration } from "@/lib/updown-pause";
import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { verifyArcTransfer } from "@/lib/arc-verify";
import { checkSolanaTransfer } from "@/lib/solana/verify-transfer";


/**
 * POST /api/updown/bet
 * Called after on-chain USDC transfer succeeds.
 * Inserts bet + atomically increments pool_up or pool_down.
 */
export async function POST(req: Request) {
  try {
  // 1. Auth: session Supabase requise
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const sessionWallet = user.app_metadata?.wallet_address as string | undefined;
  if (!sessionWallet) {
    return NextResponse.json({ error: "No wallet in session" }, { status: 401 });
  }
  if (await isBanned(sessionWallet, true)) return NextResponse.json({ error: "This account is suspended" }, { status: 403 });
  if (!(await rateHit(`bet:${sessionWallet}`, 30, 600_000))) return NextResponse.json({ error: "Too many bets, slow down" }, { status: 429 });

  const body = await req.json() as {
    market_id:      string;
    wallet_address: string;
    direction:      "up" | "down";
    amount:         number;
    tx_signature:   string;
    chain?:         string;
  };

  const { market_id, wallet_address, direction, amount } = body;
  // Hash Arc en minuscules : un même hash ne s'enregistre qu'une fois, quelle que soit la casse
  const tx_signature = body.chain === "arc" && typeof body.tx_signature === "string" ? body.tx_signature.toLowerCase() : body.tx_signature;

  if (!market_id || !wallet_address || !direction || !amount || !tx_signature) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  if (!["up", "down"].includes(direction)) {
    return NextResponse.json({ error: "Invalid direction" }, { status: 400 });
  }
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 1e9) {
    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
  }


  // 2. Wallet dans le body doit correspondre à la session
  const isArc = body.chain === "arc";
  const sameWallet = isArc
    ? wallet_address.toLowerCase() === sessionWallet.toLowerCase()
    : wallet_address === sessionWallet;
  if (!sameWallet) {
    return NextResponse.json({ error: "Wallet mismatch" }, { status: 403 });
  }
  if (isArc && !/^0x[0-9a-fA-F]{40}$/.test(wallet_address)) {
    return NextResponse.json({ error: "Invalid Arc wallet" }, { status: 400 });
  }

  const admin = createAdminClient() as any;

  // 3. Verify market is still open for betting
  const { data: market, error: mErr } = await admin
    .from("updown_markets")
    .select("id, status, opens_at, resolve_at, duration_min")
    .eq("id", market_id)
    .single();

  if (mErr || !market) {
    return NextResponse.json({ error: "Market not found" }, { status: 404 });
  }
  // 3b. Vérification on-chain : la tx doit réellement avoir payé la mise
  if (isArc) {
    const v = await verifyArcTransfer({
      hash: tx_signature,
      from: wallet_address,
      minUsdc: Number(amount),
      memoIncludes: [`market=${market_id}`, `dir=${direction}`],
    });
    if (v === "mismatch") {
      return NextResponse.json({ error: "Transaction does not match this bet" }, { status: 400 });
    }
    if (v === "unverified") return NextResponse.json({ error: "Could not confirm the transaction yet, retry in a few seconds" }, { status: 503 });
  } else {
    const v = await checkSolanaTransfer(tx_signature, "usdc", Number(amount), sessionWallet);
    if (v === "mismatch") {
      return NextResponse.json({ error: "Transaction does not match this bet" }, { status: 400 });
    }
    if (v === "unverified") return NextResponse.json({ error: "Could not confirm the transaction yet, retry in a few seconds" }, { status: 503 });
  }

  // 3c. L'argent est déjà payé : si le round ne prend plus de mises, la mise est rendue dans le solde au lieu d'être refusée.
  //     Payée à temps mais reçue après la fermeture (réseau lent) : acceptée, l'heure est lue sur la chaîne.
  let late = market.status !== "open" || isPausedDuration(Number(market.duration_min));
  if (!late) {
    const inTime = await paidBefore(tx_signature, betsCloseAt(market));
    if (inTime === null) return NextResponse.json({ error: "Could not confirm the transaction yet, retry in a few seconds" }, { status: 503 });
    late = !inTime;
  }

  // 4. Insert bet (tx_signature unique prevents double-submit)
  // BUG-UD-4 FIX: insérer en "pending", l'admin approuve via /api/admin/updown/bets.
  // Le pool est incrémenté à l'approbation (cohérent avec les autres marchés).
  // Une transaction ne paie qu'une seule chose, tous flux confondus
  if (!(await claimPayment(tx_signature, "updown", wallet_address))) {
    return NextResponse.json({ error: "This transaction has already been used" }, { status: 409 });
  }
  const { error: betErr } = await admin.from("updown_bets").insert({
    id:             crypto.randomUUID(),
    market_id,
    wallet_address: isArc ? wallet_address.toLowerCase() : wallet_address,
    direction,
    amount,
    tx_signature,
    status:         late ? "refunded" : "pending",
    ...(late ? { payout: amount } : {}),
  });

  if (betErr) {
    if (betErr.code !== "23505") await releasePayment(tx_signature);
    if (betErr.code === "23505") {
      return NextResponse.json({ error: "Transaction already submitted" }, { status: 409 });
    }
    return serverError("updown/bet", betErr);
  }

  return NextResponse.json({ ok: true, refunded: late });
  } catch (err) {
    console.error("[updown/bet] unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
