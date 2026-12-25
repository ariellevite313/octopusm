/**
 * POST /api/levels/claim { coin } : demande toutes les primes disponibles en une fois.
 * Gains recalculés ici ; montants, seuils et plafond de 5 % appliqués par la base. L'admin paie avec son wallet (aucune clé sur le serveur).
 */
import { NextResponse } from "next/server";
import { rateHit } from "@/lib/rate-limit";
import { requireWallet } from "@/lib/social/session";
import { createAdminClient } from "@/lib/supabase/server";
import { earnedOf } from "@/lib/earning-levels-server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  if (!(await rateHit(`level-claim:${s.wallet}`, 10, 3600_000))) return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { coin?: unknown };
  const coin = b.coin === "usdt" ? "usdt" : b.coin === "usdc" ? "usdc" : null;
  // Compte 0x : payé sur Arc, où la monnaie est l'USDC
  if (!coin || (coin === "usdt" && s.wallet.startsWith("0x"))) return NextResponse.json({ error: "Choose a currency" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  try {
    const e = await earnedOf(db, s.wallet);
    const { data, error } = await db.rpc("claim_level_rewards", { p_wallet: s.wallet, p_earned: e.total, p_base: e.base, p_coin: coin });
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "No bonus to claim right now" }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[levels/claim]", (err as Error).message);
    return NextResponse.json({ error: "Could not send your request, try again" }, { status: 503 });
  }
}
