import { rateHit } from "@/lib/rate-limit";
import { isBanned } from "@/lib/moderation";
import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { availableWithdrawBalance } from "@/lib/withdraw-balance";

// Minimums: 2 USDC, 500K CLT
const MIN: Record<string, number> = { usdc: 2, clawdtrust: 500_000 };

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await (supabase as any).auth.getUser();
  const wallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!wallet) return NextResponse.json({ withdrawals: [] });

  const admin = createAdminClient() as any;
  const { data, error } = await admin
    .from("withdrawal_requests")
    .select("*")
    .eq("wallet_address", wallet)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ withdrawals: data ?? [] });
}

/** DELETE /api/withdraw, cancel own pending withdrawal */
export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await (supabase as any).auth.getUser();
  const wallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!wallet) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: { id: string };
  if (!(await rateHit(`withdraw-cancel:${wallet}`, 10, 3600_000))) return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const { id } = body;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const admin = createAdminClient() as any;

  // Only allow deleting own pending requests (never approved/paid)
  const { data, error } = await admin
    .from("withdrawal_requests")
    .delete()
    .eq("id", id)
    .eq("wallet_address", wallet)
    .eq("status", "pending")
    .select("id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data || data.length === 0)
    return NextResponse.json(
      { error: "Request not found or cannot be cancelled (only pending requests can be cancelled)" },
      { status: 404 }
    );

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  // Auth
  const supabase = await createClient();
  const { data: { user } } = await (supabase as any).auth.getUser();
  const wallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!wallet) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  // Parse body
  if (await isBanned(wallet, true)) return NextResponse.json({ error: "This account is suspended" }, { status: 403 });
  if (!(await rateHit(`withdraw:${wallet}`, 5, 3600_000))) return NextResponse.json({ error: "Too many withdrawal requests, try again later" }, { status: 429 });
  let body: { token: string; amount: number };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const { token, amount } = body;

  // Validate token
  if (!["usdc", "clawdtrust"].includes(token))
    return NextResponse.json({ error: "Invalid token" }, { status: 400 });

  // Validate amount
  const parsed = Number(amount);
  if (!Number.isFinite(parsed) || parsed <= 0)
    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });

  const min = MIN[token];
  if (parsed < min)
    return NextResponse.json(
      { error: `Minimum withdrawal is ${token === "usdc" ? `$${min} USDC` : `${(min / 1_000_000).toFixed(1)}M CLT`}` },
      { status: 400 }
    );

  const admin = createAdminClient() as any;

  // ── Calculer la balance réelle disponible côté serveur (même calcul que le paiement automatique) ──
  const availableBalance = await availableWithdrawBalance(admin, wallet, token as "usdc" | "clawdtrust").catch((e) => {
    console.error("[withdraw] balance", e);
    return null;
  });
  if (availableBalance === null) return NextResponse.json({ error: "Could not read your balance right now, try again" }, { status: 503 });

  console.log(`[withdraw] wallet=${wallet} token=${token} requested=${parsed} available=${availableBalance}`);

  if (parsed > availableBalance)
    return NextResponse.json(
      { error: `Insufficient balance. Available: ${token === "usdc" ? `$${availableBalance.toFixed(2)} USDC` : `${Math.floor(availableBalance).toLocaleString("en-US")} CLT`}` },
      { status: 400 }
    );

  // ── Check pour retrait en attente (un à la fois par token) ───────────────
  const { data: existing } = await admin
    .from("withdrawal_requests")
    .select("id, status")
    .eq("wallet_address", wallet)
    .eq("token", token)
    .in("status", ["pending", "approved"])
    .limit(1);

  if (existing && existing.length > 0) {
    const st = existing[0].status === "approved" ? "approved" : "pending";
    return NextResponse.json(
      { error: `A ${st} withdrawal request already exists for this token. The admin must mark it as paid before submitting a new one.` },
      { status: 409 }
    );
  }

  // Insert
  const { error } = await admin.from("withdrawal_requests").insert({
    wallet_address: wallet,
    token,
    amount: parsed,
    status: "pending",
  });

  if (error) {
    // Index unique (wallet, token) sur les demandes ouvertes : une requête parallèle a gagné la course
    if (error.code === "23505") {
      return NextResponse.json({ error: "A withdrawal request already exists for this token. The admin must mark it as paid before submitting a new one." }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
