/**
 * GET /api/levels            : mon niveau de gains, d'où ils viennent, primes à demander (session obligatoire)
 * GET /api/levels?wallet=…   : niveau public seulement (badge du profil et du menu), sans aucun montant
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { requireWallet } from "@/lib/social/session";
import { createAdminClient } from "@/lib/supabase/server";
import { EARNING_LEVELS, PAY_FROM_USD } from "@/lib/earning-levels";
import { cachedLevel, earnedOf } from "@/lib/earning-levels-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "levels", 60); if (lim) return lim; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const w = new URL(req.url).searchParams.get("wallet");
  if (w !== null) {
    if (!/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(w)) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
    return NextResponse.json({ level: await cachedLevel(db, w) }, { headers: { "Cache-Control": "public, max-age=300" } });
  }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  try {
    const e = await earnedOf(db, s.wallet);
    const [{ data: done, error: e1 }, { data: claims, error: e2 }] = await Promise.all([
      db.from("level_rewards").select("level, claim_id").eq("wallet", s.wallet),
      db.from("level_claims").select("id, levels, amount_usd, has_gift, coin, status, paid_tx, reason, created_at").eq("wallet", s.wallet).order("created_at", { ascending: false }).limit(20),
    ]);
    if (e1 || e2) throw new Error((e1 ?? e2).message);
    const asked = new Set(((done ?? []) as { level: number }[]).map((r) => r.level));
    const claimable = EARNING_LEVELS.map((_, i) => i).filter((i) => i <= e.level && i > e.base && !asked.has(i));
    const claimableUsd = claimable.reduce((a, i) => a + EARNING_LEVELS[i].reward, 0);
    return NextResponse.json({
      total: e.total, parts: { tokens: e.tokens, markets: e.markets, referral: e.referral }, level: e.level, base: e.base, pending: e.pending,
      claimable, claimableUsd, payable: claimableUsd >= PAY_FROM_USD, claims: claims ?? [],
      coins: s.wallet.startsWith("0x") ? ["usdc"] : ["usdc", "usdt"],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[levels]", (err as Error).message);
    return NextResponse.json({ error: "Could not read your level right now, try again" }, { status: 503 });
  }
}
