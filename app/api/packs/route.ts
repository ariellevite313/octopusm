/** GET /api/packs : packs, solde Omero, pack gratuit du jour et mes dernières cartes (wallet de la session). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { omeroBalance } from "@/lib/profile-anims";
import { FREE_PACK_NEED, ODDS, PACKS } from "@/lib/packs";

export const dynamic = "force-dynamic";
const evm = (w: string) => /^0x[0-9a-fA-F]{40}$/.test(w);

export async function GET() {
  const base = { packs: PACKS, odds: ODDS, freeNeed: FREE_PACK_NEED };
  const w = await getWalletAddress().catch(() => null);
  if (!w) return NextResponse.json({ ...base, balance: null, freeAt: null, freeEligible: false, gifts: [], cards: [] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [balance, earned, lastFree, cards, gifts] = await Promise.all([
    omeroBalance(db, w),
    db.from("leaderboard_octo").select("total_octo")[evm(w) ? "ilike" : "eq"]("wallet_address", w).maybeSingle(),
    db.from("pack_openings").select("created_at")[evm(w) ? "ilike" : "eq"]("wallet", w).eq("free", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("pack_openings").select("id, pack, rarity, reward, free, created_at")[evm(w) ? "ilike" : "eq"]("wallet", w).order("created_at", { ascending: false }).limit(60),
    // Packs gagnés en montant de niveau, pas encore ouverts
    db.from("pack_gifts").select("id, level, pack")[evm(w) ? "ilike" : "eq"]("wallet", w).is("opened_at", null).order("level"),
  ]);
  const last = lastFree?.data?.created_at ? Date.parse(lastFree.data.created_at) : 0;
  return NextResponse.json({
    ...base,
    balance,
    freeEligible: Number(earned?.data?.total_octo ?? 0) >= FREE_PACK_NEED,
    // Prochain pack gratuit (null = disponible maintenant)
    freeAt: last && Date.now() - last < 86_400_000 ? new Date(last + 86_400_000).toISOString() : null,
    gifts: gifts?.data ?? [],
    cards: cards?.data ?? [],
  }, { headers: { "Cache-Control": "no-store" } });
}
