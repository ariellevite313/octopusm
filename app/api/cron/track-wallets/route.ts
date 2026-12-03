/**
 * GET /api/cron/track-wallets : à appeler toutes les 5 minutes (avec le secret cron).
 * Suit les tokens Solana tendance et nouveaux du Terminal : garde leurs trades, recalcule KOLs, smart money,
 * acheteurs et top 10 holders. Une fois par heure, recalcule la liste des wallets qui gagnent (smart money).
 * GeckoTerminal limite les appels gratuits : 10 tokens par passage, les moins récemment suivis d'abord.
 */
import { NextResponse } from "next/server";
import { cronDenied } from "@/lib/auth/cron";
import { createAdminClient } from "@/lib/supabase/server";
import { terminalList, type TerminalToken } from "@/lib/terminal";
import { trackToken } from "@/lib/wallet-track";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PER_RUN = 10;

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [trending, fresh] = await Promise.all([
    terminalList("trending", "", "solana").catch(() => [] as TerminalToken[]),
    terminalList("new", "", "solana").catch(() => [] as TerminalToken[]),
  ]);
  const seen = new Set<string>();
  const all = [...trending, ...fresh].filter((t) => t.pool && !seen.has(t.mint) && seen.add(t.mint));
  // Les moins récemment suivis d'abord
  const { data } = await db.from("token_wallet_stats").select("mint, updated_at").in("mint", all.map((t) => t.mint));
  const at = new Map(((data ?? []) as { mint: string; updated_at: string }[]).map((r) => [r.mint, Date.parse(r.updated_at)]));
  const pick = all.sort((a, b) => (at.get(a.mint) ?? 0) - (at.get(b.mint) ?? 0)).slice(0, PER_RUN);
  let ok = 0;
  for (const t of pick) {
    if (await trackToken(t).catch(() => null)) ok++;
    await new Promise((r) => setTimeout(r, 1000)); // limite gratuite de GeckoTerminal
  }
  // Smart money : une fois par heure (premières minutes de l'heure)
  let smart: number | null = null;
  if (new Date().getUTCMinutes() < 5) {
    const r = await db.rpc("refresh_smart_wallets").then((x: { data: number }) => x, () => ({ data: null }));
    smart = r.data;
  }
  return NextResponse.json({ tracked: ok, candidates: all.length, smart });
}
