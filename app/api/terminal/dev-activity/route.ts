/**
 * GET /api/terminal/dev-activity?mint= : le dev (créateur) d'un token Solana et ses achats / ventes de ce token,
 * lus sur la blockchain (150 dernières transactions de son compte de ce token). Pour la bulle « DEV » du graphique.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { devInfo } from "@/lib/dev-info";
import { chainTrades } from "@/lib/replay-chain";

export const dynamic = "force-dynamic";
const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(req: Request) {
  { const lim = await limited(req, "dev-activity", 30); if (lim) return lim; }
  const mint = new URL(req.url).searchParams.get("mint") ?? "";
  if (!SOL_ADDR.test(mint)) return NextResponse.json({ dev: null, trades: [] });
  const hit = cache.get(mint);
  if (hit && Date.now() - hit.at < 60_000) return NextResponse.json(hit.body);
  const info = await devInfo(mint).catch(() => null);
  const trades = info?.dev ? await chainTrades(info.dev, mint).catch(() => []) : [];
  const body = { dev: info?.dev ?? null, hold: info?.hold ?? null, trades: trades.map((t) => ({ side: t.side, tokens: t.tokens, sol: t.sol, usd: t.usd, time: t.time, sig: t.sig })) };
  cache.set(mint, { at: Date.now(), body });
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=30" } });
}
