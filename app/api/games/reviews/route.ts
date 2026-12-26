/**
 * GET    /api/games/reviews                      : note moyenne, derniers avis visibles, et mes avis
 * POST   /api/games/reviews { game, rating, body } : donner ou modifier son avis (un par jeu et par compte)
 * DELETE /api/games/reviews { game }              : retirer son avis
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";
import { isBanned, moderateText } from "@/lib/moderation";
import { limited } from "@/lib/limit";
import { rateHit } from "@/lib/rate-limit";
import { checkReview, isGameId } from "@/lib/games";

export const dynamic = "force-dynamic";
const norm = (w: string) => (/^0x/i.test(w) ? w.toLowerCase() : w);
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
type Row = { id: string; game: string; wallet: string; rating: number; body: string; updated_at: string; hidden: boolean };

export async function GET(req: Request) {
  { const lim = await limited(req, "game-reviews", 60); if (lim) return lim; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const me = await getWalletAddress();
  const [{ data, error }, { data: sum }, { data: own }] = await Promise.all([
    db.from("game_reviews").select("id, game, wallet, rating, body, updated_at").eq("hidden", false).order("updated_at", { ascending: false }).limit(50),
    db.rpc("game_reviews_summary"),
    me ? db.from("game_reviews").select("game, rating, body").eq("wallet", norm(me)).limit(100) : Promise.resolve({ data: [] }),
  ]);
  if (error) { console.error("[games/reviews]", error.message); return fail("Could not load the reviews, try again", 503); }
  const rows = (data ?? []) as Row[];
  const profiles = await getProfiles(db, rows.map((r) => r.wallet));
  const s = (Array.isArray(sum) ? sum[0] : sum) as { total: number; average: number | null } | null;
  return NextResponse.json({
    total: Number(s?.total ?? 0), average: s?.average == null ? null : Number(s.average),
    reviews: rows.map((r) => ({ id: r.id, game: r.game, wallet: r.wallet, name: profiles.get(r.wallet)?.name ?? null, avatar: profiles.get(r.wallet)?.avatar_src ?? null, rating: r.rating, body: r.body, at: r.updated_at })),
    mine: own ?? [],
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const me = norm(s.wallet);
  if (await isBanned(me, true)) return fail("This account is suspended", 403);
  if (!(await rateHit(`game-review:${me}`, 10, 3_600_000))) return fail("Too many reviews, try again later", 429);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const v = checkReview(b);
  if ("error" in v) return fail(v.error);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: game } = await db.from("games").select("id").eq("id", v.review.game).eq("status", "live").maybeSingle();
  if (!game) return fail("Unknown game", 404);
  // Anti faux avis : même règle que le Store, un compte de moins de 24 h ne note pas
  const { data: acct } = await (me.startsWith("0x") ? db.from("wallets").select("created_at").ilike("address", me) : db.from("wallets").select("created_at").eq("address", me)).limit(1).maybeSingle();
  if (!acct?.created_at || Date.now() - Date.parse(acct.created_at) < 86_400_000) return fail("Your account is too new to leave a review, come back tomorrow", 403);
  if ((await moderateText(v.review.body)) === "blocked") return fail("This text is not allowed");
  // « hidden » n'est jamais envoyé : un avis caché par l'équipe reste caché même modifié
  const { error } = await db.from("game_reviews").upsert({ ...v.review, wallet: me, updated_at: new Date().toISOString() }, { onConflict: "game,wallet" });
  if (error) { console.error("[games/reviews]", error.message); return fail("Could not save your review", 500); }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { game } = (await req.json().catch(() => ({}))) as { game?: unknown };
  if (!isGameId(game)) return fail("Unknown game");
  // Un avis caché reste en base : sinon il suffirait de le supprimer et de le republier
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (createAdminClient() as any).from("game_reviews").delete().eq("game", game).eq("wallet", norm(s.wallet)).eq("hidden", false);
  return error ? fail("It did not work, try again", 500) : NextResponse.json({ ok: true });
}
