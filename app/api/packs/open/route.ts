/**
 * POST /api/packs/open { pack, free? } ou { gift } (pack gagné à un niveau) : ouvre un pack Omero. Le tirage est fait ici (crypto), puis la base vérifie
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
  gift_used: ["This pack is already open", 409],
  invalid: ["Invalid pack", 400],
};

export async function POST(req: Request) {
  { const lim = await limited(req, "pack-open", 30, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const j = (await req.json().catch(() => ({}))) as { pack?: string; free?: boolean; gift?: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  // Pack offert : lu en base, jamais dans la requête
  let gift: { id: string; pack: string } | null = null;
  if (j.gift !== undefined) {
    if (!/^[0-9a-f-]{36}$/i.test(String(j.gift))) return NextResponse.json({ error: "Invalid pack" }, { status: 400 });
    const { data: g } = await db.from("pack_gifts").select("id, pack")[s.wallet.startsWith("0x") ? "ilike" : "eq"]("wallet", s.wallet).eq("id", j.gift).is("opened_at", null).maybeSingle();
    if (!g) return NextResponse.json({ error: "This pack is already open" }, { status: 409 });
    gift = g;
  }
  const free = !gift && j.free === true;
  const pack = packOf(gift ? gift.pack : free ? FREE_PACK : j.pack);
  if (!pack) return NextResponse.json({ error: "Invalid pack" }, { status: 400 });
  const roll = randomInt(0, 1_000_000);
  const rarity = rarityFor(roll);
  const reward = rewardOf(pack, rarity);
  const { data, error } = gift ? await db.rpc("open_gift_pack", {
    p_wallet: s.wallet, p_gift: gift.id, p_pack: pack.id, p_rarity: rarity, p_reward: reward, p_roll: roll,
  }) : await db.rpc("open_omero_pack", {
    p_wallet: s.wallet, p_pack: pack.id, p_cost: pack.price, p_rarity: rarity, p_reward: reward, p_roll: roll, p_free: free, p_free_need: FREE_PACK_NEED,
  });
  if (error) return NextResponse.json({ error: "Packs are not available yet" }, { status: 503 });
  if (data?.error) { const [msg, code] = ERRORS[data.error] ?? ["Something went wrong", 400]; return NextResponse.json({ error: msg }, { status: code }); }
  return NextResponse.json({ ok: true, pack: pack.id, rarity, reward, roll, balance: Number(data?.balance ?? 0) });
}
