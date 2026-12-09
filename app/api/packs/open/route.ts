/**
 * POST /api/packs/open { pack, free? } : ouvre un pack Omero. Le tirage est fait ici (crypto), puis la base vérifie
 * le solde, débite, crédite le gain et l'enregistre en une seule transaction.
 */
import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { FREE_PACK, FREE_PACK_NEED, packOf, rarityFor, rewardOf } from "@/lib/packs";

const ERRORS: Record<string, [string, number]> = {
  insufficient_balance: ["Not enough Omero", 402],
  free_used: ["Your free pack is already used today", 429],
  free_locked: ["Earn 10,000 Omero to unlock the free pack", 403],
  invalid: ["Invalid pack", 400],
};

export async function POST(req: Request) {
  { const lim = await limited(req, "pack-open", 30, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const j = (await req.json().catch(() => ({}))) as { pack?: string; free?: boolean };
  const free = j.free === true;
  const pack = packOf(free ? FREE_PACK : j.pack);
  if (!pack) return NextResponse.json({ error: "Invalid pack" }, { status: 400 });
  const roll = randomInt(0, 1_000_000);
  const rarity = rarityFor(roll);
  const reward = rewardOf(pack, rarity);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data, error } = await db.rpc("open_omero_pack", {
    p_wallet: s.wallet, p_pack: pack.id, p_cost: pack.price, p_rarity: rarity, p_reward: reward, p_roll: roll, p_free: free, p_free_need: FREE_PACK_NEED,
  });
  if (error) return NextResponse.json({ error: "Packs are not available yet" }, { status: 503 });
  if (data?.error) { const [msg, code] = ERRORS[data.error] ?? ["Something went wrong", 400]; return NextResponse.json({ error: msg }, { status: code }); }
  return NextResponse.json({ ok: true, pack: pack.id, rarity, reward, roll, balance: Number(data?.balance ?? 0) });
}
