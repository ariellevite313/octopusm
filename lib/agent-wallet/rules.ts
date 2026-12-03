/**
 * Règles de trading de Janus fixées par l'humain : suivre ses filtres du Terminal, montant et glissement par défaut,
 * prise de profit et stop loss posés automatiquement après chaque achat. Lecture des filtres de l'humain,
 * fiche d'un token pour les vérifier, et liste des tokens qui passent ces filtres.
 */
import { createAdminClient } from "@/lib/supabase/server";
import { gtJson, mapPools, terminalList, type GtPool, type TerminalToken } from "@/lib/terminal";
import { enrichDex } from "@/lib/dexscreener";
import { attachTrack, trackToken } from "@/lib/wallet-track";
import { cleanFilters, countFilters, whyNot, type TermFilters } from "@/lib/terminal-filters";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;

export type JanusRules = { follow_filters: boolean; buy_sol: number | null; slippage_bps: number | null; tp_pct: number | null; sl_pct: number | null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rulesOf = (w: any): JanusRules => ({
  follow_filters: w?.follow_filters === true,
  buy_sol: w?.buy_sol != null ? Number(w.buy_sol) : null,
  slippage_bps: w?.slippage_bps != null ? Number(w.slippage_bps) : null,
  tp_pct: w?.tp_pct != null ? Number(w.tp_pct) : null,
  sl_pct: w?.sl_pct != null ? Number(w.sl_pct) : null,
});

/** Réglages envoyés par l'humain : valeurs vérifiées, null pour effacer. */
export function parseRules(b: Record<string, unknown>): { ok: true; v: Record<string, number | boolean | null> } | { ok: false; error: string } {
  const v: Record<string, number | boolean | null> = {};
  if (b.follow_filters !== undefined) { if (typeof b.follow_filters !== "boolean") return { ok: false, error: "follow_filters must be true or false" }; v.follow_filters = b.follow_filters; }
  const num = (k: string, lo: number, hi: number, int = false) => {
    if (b[k] === undefined) return null;
    if (b[k] === null || b[k] === "") { v[k] = null; return null; }
    const n = Number(b[k]);
    if (!Number.isFinite(n) || n < lo || n > hi) return `${k} must be between ${lo} and ${hi}`;
    v[k] = int ? Math.round(n) : Math.round(n * 1e4) / 1e4;
    return null;
  };
  const err = num("buy_sol", 0.0001, 1000) ?? num("slippage_bps", 10, 1000, true) ?? num("tp_pct", 10, 10000) ?? num("sl_pct", 1, 90);
  return err ? { ok: false, error: err } : { ok: true, v };
}

/** Filtres du Terminal de l'humain (vides s'il n'en a pas enregistré). */
export async function ownerFilters(owner: string): Promise<TermFilters> {
  const { data } = await db().from("terminal_filters").select("filters").eq("wallet", owner).maybeSingle();
  return cleanFilters(data?.filters ?? {});
}

/** Fiche d'un token Solana (pool le plus liquide sur GeckoTerminal, réseaux sociaux DexScreener). null si introuvable. */
export async function tokenSnapshot(mint: string): Promise<TerminalToken | null> {
  const j = await gtJson(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/pools?include=base_token,quote_token&page=1`).catch(() => null) as { data?: GtPool[]; included?: never[] } | null;
  if (!j) return null;
  const list = mapPools(j, "solana").filter((t) => t.mint === mint).sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
  const t = list[0] ?? null;
  if (t) await Promise.all([enrichDex([t]).catch(() => {}), attachTrack([t]).catch(() => {})]);
  return t;
}

/** Vérifie un achat de Janus contre les filtres de l'humain. Renvoie la raison du refus, ou null. */
export async function filterBlock(owner: string, mint: string): Promise<string | null> {
  const f = await ownerFilters(owner);
  if (!countFilters(f)) return null;
  const t = await tokenSnapshot(mint);
  if (!t) return "this token could not be checked against your human's filters (no market data)";
  // Filtre sur les KOLs, la smart money ou le top 10 et token pas encore suivi : on le suit tout de suite
  if (!t.track && (f.r?.kols || f.r?.smart || f.r?.top10 || f.r?.devHold || f.r?.devLaunched || f.r?.devMigrated || f.r?.devMigratedPct || f.s?.devHolding || f.s?.devSold)) t.track = (await trackToken(t).catch(() => null)) ?? undefined;
  const why = whyNot(t, f);
  return why ? `this token does not pass your human's Terminal filters (${why})` : null;
}

/** Tokens du Terminal (tendance, nouveaux, volume) qui passent les filtres de l'humain. */
export async function scanTokens(owner: string, kind: "trending" | "new" | "volume", limit = 20) {
  const f = await ownerFilters(owner);
  const rows = await terminalList(kind, "", "solana").catch(() => [] as TerminalToken[]);
  // Réseaux sociaux et « Dex payé » viennent de DexScreener : seulement si un filtre en a besoin
  if (f.handles || f.s) await enrichDex(rows).catch(() => {});
  await attachTrack(rows).catch(() => {});
  const now = Date.now();
  const out = rows.filter((t) => !t.soon && !t.href && !whyNot(t, f, now)).slice(0, Math.min(50, Math.max(1, limit)));
  return {
    filters_active: countFilters(f), filters: f,
    tokens: out.map((t) => ({
      mint: t.mint, symbol: t.symbol, name: t.name, price_usd: t.price, market_cap_usd: t.mcap, liquidity_usd: t.liquidity, volume_24h_usd: t.volume24h,
      change_5m_pct: t.change5m ?? null, change_1h_pct: t.change1h ?? null, change_24h_pct: t.change24h, created_at: t.createdAt, launchpad: t.dexId ?? null,
      dev: t.track?.dev ?? null, dev_holding_pct: t.track?.devHold ?? null, dev_launched: t.track?.devLaunched ?? null, dev_migrated: t.track?.devMigrated ?? null,
      kols_24h: t.track?.kols ?? null, smart_money_24h: t.track?.smart ?? null, top10_holding_pct: t.track?.top10 ?? null,
      txns_24h: t.frames?.h24 ? { buys: t.frames.h24.buys, sells: t.frames.h24.sells, makers: t.frames.h24.makers } : null,
    })),
  };
}
