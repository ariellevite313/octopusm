/**
 * GET /api/terminal/top-traders : ceux qui ont le plus gagné sur OM, en $ (chill, frais créateur, prédictions ; OMERO exclu),
 * mélangés avec les meilleurs traders du Terminal (gains déjà réalisés sur leurs ventes, 30 derniers jours).
 */
import { withoutHidden } from "@/lib/leaderboard-hidden";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getProfiles } from "@/lib/profiles";
import { loadEarnerRows, rankEarners } from "@/lib/top-earners";
import { buildTraderBoard } from "@/lib/trader-board";

export const dynamic = "force-dynamic";
let cache: { at: number; v: unknown } | null = null;

async function solUsd(): Promise<number> {
  try {
    const r = await fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", { signal: AbortSignal.timeout(4000) });
    return Number(((await r.json()) as { data?: { amount?: string } }).data?.amount) || 0;
  } catch { return 0; }
}

export async function GET() {
  if (cache && Date.now() - cache.at < 5 * 60_000) return NextResponse.json(cache.v);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [top, board] = await Promise.all([
    solUsd().then((p) => loadEarnerRows(db, p)).then((r) => rankEarners(r, 10)).catch(() => []),
    buildTraderBoard(db, "30d", "all").catch(() => []),
  ]);
  const realized = board.filter((b) => b.pnlUsd > 0).slice(0, 10);
  const prof = await getProfiles(db, [...top.map((t) => t.wallet), ...realized.map((b) => b.wallet)]).catch(() => new Map());
  const earn = top.map((t) => ({ kind: "earn" as const, wallet: t.wallet, usd: Math.round(t.usd * 100) / 100, parts: t.parts, name: prof.get(t.wallet)?.name ?? null, avatar: prof.get(t.wallet)?.avatar_src ?? null }));
  const trade = realized.map((b) => ({ kind: "trade" as const, wallet: b.wallet, usd: Math.round(b.pnlUsd * 100) / 100, token: b.tokens[0] ?? null, name: b.name || prof.get(b.wallet)?.name || null, avatar: b.avatar || prof.get(b.wallet)?.avatar_src || null }));
  // Les deux listes défilent ensemble, une carte sur deux
  const traders: (typeof earn[number] | typeof trade[number])[] = [];
  for (let i = 0; i < Math.max(earn.length, trade.length); i++) { if (earn[i]) traders.push(earn[i]); if (trade[i]) traders.push(trade[i]); }
  const v = { traders: await withoutHidden(traders, (t) => t.wallet) };
  cache = { at: Date.now(), v };
  return NextResponse.json(v);
}
