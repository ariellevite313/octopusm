/**
 * POST /api/profile/cosmetics : animations de son propre profil.
 *   { action: "equip", frame: FrameId | null }  porte un contour (niveau atteint ou acheté) ou l'enlève
 *   { action: "buy", frame: FrameId }           achète un contour de la boutique en Omero
 *   { action: "buddies", on: boolean }          affiche ou cache les mascottes de la bannière
 *   { action: "anim", anim: AnimId | null }     porte une animation d'avatar (solde Omero suffisant) ou l'enlève
 *   { action: "crown", on: boolean }            pose ou retire la couronne royale (1 milliard d'Omero)
 * L'admin a accès à toutes les animations, contours et à la couronne, sans niveau ni Omero.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireSessionWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { canUseFrame, frameOf, isFrameId } from "@/lib/profile-cosmetics";
import { ROYAL_CROWN_NEED, animOf, canUseAnim, isAnimId, omeroBalance } from "@/lib/profile-anims";
import { isAdminCaller } from "@/lib/auth/is-admin";

const isEvm = (w: string) => /^0x[0-9a-fA-F]{40}$/.test(w);
const ERRORS: Record<string, [string, number]> = {
  owned: ["You already own this animation", 409],
  insufficient_balance: ["Not enough Omero", 402],
};

export async function POST(req: Request) {
  { const lim = await limited(req, "profile-cosmetics", 20, 60_000); if (lim) return lim; }
  const s = await requireSessionWallet();
  if ("error" in s) return s.error;
  const wallet = s.wallet;
  const b = (await req.json().catch(() => ({}))) as { action?: string; frame?: unknown; on?: unknown; anim?: unknown };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const by = isEvm(wallet) ? "ilike" : "eq";
  const admin = await isAdminCaller();
  const done = (extra: Record<string, unknown> = {}) => { try { revalidatePath(`/profile/${wallet}`); } catch { /* sans effet */ } return NextResponse.json({ ok: true, ...extra }); };

  if (b.action === "buddies") {
    const { error } = await db.from("wallets").update({ profile_buddies: b.on === true })[by]("address", wallet);
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    return done();
  }

  if (b.action === "anim") {
    if (b.anim !== null && !isAnimId(b.anim)) return NextResponse.json({ error: "Unknown animation" }, { status: 400 });
    if (b.anim !== null) {
      const a = animOf(b.anim as string)!;
      if (!admin && a.need > 0 && !canUseAnim(a, await omeroBalance(db, wallet))) return NextResponse.json({ error: "Not enough Omero for this animation" }, { status: 403 });
    }
    const { error } = await db.from("wallets").update({ profile_anim: b.anim })[by]("address", wallet);
    // Une seule décoration à la fois : une animation remplace la bordure de trading (colonne absente avant migration : sans effet)
    if (!error && b.anim) await db.from("wallets").update({ profile_border: null })[by]("address", wallet).then(() => {}, () => {});
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    return done();
  }

  if (b.action === "crown") {
    const on = b.on === true;
    if (on && !admin && (await omeroBalance(db, wallet)) < ROYAL_CROWN_NEED) return NextResponse.json({ error: "Not enough Omero for the royal crown" }, { status: 403 });
    const { error } = await db.from("wallets").update({ profile_crown: on })[by]("address", wallet);
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    return done();
  }

  if (b.action === "equip") {
    if (b.frame === null) {
      const { error } = await db.from("wallets").update({ profile_frame: null })[by]("address", wallet);
      if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
      return done();
    }
    if (!isFrameId(b.frame)) return NextResponse.json({ error: "Unknown animation" }, { status: 400 });
    const frame = frameOf(b.frame)!;
    const [{ data: lb }, { data: own }] = await Promise.all([
      db.from("leaderboard_octo").select("total_octo")[by]("wallet_address", wallet).order("total_octo", { ascending: false }).limit(1).maybeSingle(),
      db.from("profile_cosmetics").select("item")[by]("wallet", wallet),
    ]);
    if (!admin && !canUseFrame(frame, Number(lb?.total_octo ?? 0), ((own ?? []) as { item: string }[]).map((x) => x.item))) {
      return NextResponse.json({ error: "This animation is locked" }, { status: 403 });
    }
    const { error } = await db.from("wallets").update({ profile_frame: frame.id })[by]("address", wallet);
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    return done();
  }

  if (b.action === "buy") {
    if (!isFrameId(b.frame)) return NextResponse.json({ error: "Unknown animation" }, { status: 400 });
    const frame = frameOf(b.frame)!;
    if (!("cost" in frame.unlock)) return NextResponse.json({ error: "This animation unlocks with your level" }, { status: 400 });
    // Admin : porté sans payer
    if (admin) { await db.from("wallets").update({ profile_frame: frame.id })[by]("address", wallet); return done(); }
    const { data, error } = await db.rpc("buy_profile_item", { p_wallet: wallet, p_item: frame.id, p_cost: frame.unlock.cost });
    if (error) { console.error("[profile/cosmetics]", error.message); return NextResponse.json({ error: "Could not buy right now" }, { status: 500 }); }
    if (data?.error) { const [msg, code] = ERRORS[data.error] ?? ["Could not buy right now", 400]; return NextResponse.json({ error: msg }, { status: code }); }
    // Portée tout de suite après l'achat
    await db.from("wallets").update({ profile_frame: frame.id })[by]("address", wallet);
    return done({ balance: data.balance });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
