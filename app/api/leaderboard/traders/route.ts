/**
 * GET /api/leaderboard/traders?period=24h|7d|30d|all&chain=all|solana|arc
 * Classement des traders d'OM (gains réalisés), squads mises en avant, rang de la personne connectée
 * et les wallets qu'elle suit (onglet « Abonnements »).
 */
import { withoutHidden } from "@/lib/leaderboard-hidden";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { limited } from "@/lib/limit";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";
import { BOARD_PERIODS, boardClans, buildTraderBoard, type BoardChain, type BoardClan, type BoardEntry, type BoardPeriod } from "@/lib/trader-board";

export const dynamic = "force-dynamic";
const cache = new Map<string, { at: number; v: BoardEntry[] }>();
let clans: { at: number; v: BoardClan[] } | null = null;

export async function GET(req: Request) {
  { const lim = await limited(req, "board", 60); if (lim) return lim; }
  const u = new URL(req.url);
  const period = (BOARD_PERIODS as string[]).includes(u.searchParams.get("period") ?? "") ? (u.searchParams.get("period") as BoardPeriod) : "24h";
  const chain: BoardChain = u.searchParams.get("chain") === "solana" ? "solana" : u.searchParams.get("chain") === "arc" ? "arc" : "all";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const key = `${period}:${chain}`;
  let hit = cache.get(key);
  if (!hit || Date.now() - hit.at > 60_000) {
    const v = await buildTraderBoard(db, period, chain).catch((e) => { console.error("[board]", e); return hit?.v ?? []; });
    hit = { at: Date.now(), v };
    cache.set(key, hit);
  }
  if (!clans || Date.now() - clans.at > 5 * 60_000) clans = { at: Date.now(), v: await boardClans(db).catch(() => clans?.v ?? []) };

  const me = await getWalletAddress();
  let following: string[] = [];
  if (me) {
    const { data } = await db.from("follows").select("following").eq("follower", me).limit(5000);
    following = ((data ?? []) as { following: string }[]).map((r) => r.following);
  }
  // Wallets retirés par un admin
  const entries = await withoutHidden(hit.v.map((e) => ({ ...e })), (e) => e.wallet);
  const mine = me ? entries.find((e) => e.wallet === me) ?? null : null;
  const meProfile = me ? (await getProfiles(db, [me]).catch(() => new Map())).get(me) : null;
  return NextResponse.json({ entries, clans: clans.v, following, me: me ? { wallet: me, rank: mine?.rank ?? null, pnlUsd: mine?.pnlUsd ?? 0, avatar: avatarOr(meProfile?.avatar_src ?? null) } : null });
}
