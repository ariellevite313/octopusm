/**
 * Bordures d'avatar gagnées en tradant sur OM.
 *   GET  /api/profile/borders               ses chiffres de trading, les bordures débloquées et celle portée
 *   POST /api/profile/borders { border }    porte une bordure débloquée (null : l'enlève)
 * Porter une bordure retire l'animation d'avatar (une seule décoration à la fois). L'admin a toutes les bordures.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireSessionWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { isAdminCaller } from "@/lib/auth/is-admin";
import { EMPTY_STATS, TRADE_BORDERS, isBorderId, unlockedBorders, type TradeStats } from "@/lib/trade-borders";

const isEvm = (w: string) => /^0x[0-9a-fA-F]{40}$/.test(w);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function statsOf(db: any, wallet: string): Promise<TradeStats> {
  const { data, error } = await db.rpc("trade_border_stats", { p_wallet: wallet });
  if (error || !data) return EMPTY_STATS;
  const n = (k: keyof TradeStats) => Number((data as Record<string, unknown>)[k] ?? 0) || 0;
  return { trades: n("trades"), volume: n("volume"), tokens: n("tokens"), maxTrade: n("maxTrade"), days: n("days"), buys: n("buys"), sells: n("sells"), chains: n("chains") };
}

export async function GET(req: Request) {
  { const lim = await limited(req, "profile-borders", 30, 60_000); if (lim) return lim; }
  const s = await requireSessionWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [stats, admin, { data: w }] = await Promise.all([
    statsOf(db, s.wallet), isAdminCaller(),
    db.from("wallets").select("profile_border")[isEvm(s.wallet) ? "ilike" : "eq"]("address", s.wallet).maybeSingle(),
  ]);
  return NextResponse.json({ stats, unlocked: admin ? TRADE_BORDERS.map((b) => b.id) : unlockedBorders(stats), equipped: w?.profile_border ?? null, admin });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "profile-borders-set", 20, 60_000); if (lim) return lim; }
  const s = await requireSessionWallet();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { border?: unknown };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const by = isEvm(s.wallet) ? "ilike" : "eq";
  if (b.border !== null && !isBorderId(b.border)) return NextResponse.json({ error: "Unknown border" }, { status: 400 });
  if (b.border !== null && !(await isAdminCaller()) && !unlockedBorders(await statsOf(db, s.wallet)).includes(b.border as string)) {
    return NextResponse.json({ error: "Trade more on OM to unlock this border" }, { status: 403 });
  }
  const patch = b.border === null ? { profile_border: null } : { profile_border: b.border, profile_anim: null };
  const { error } = await db.from("wallets").update(patch)[by]("address", s.wallet);
  if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
  try { revalidatePath(`/profile/${s.wallet}`); } catch { /* sans effet */ }
  return NextResponse.json({ ok: true });
}
