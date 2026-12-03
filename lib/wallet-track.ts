/**
 * Suivi des wallets fait par OM, avec des sources gratuites :
 *  - les derniers trades de chaque token du Terminal (GeckoTerminal) sont gardés (wallet_trades) ;
 *  - les wallets qui gagnent (smart money) en sont déduits chaque heure (refresh_smart_wallets) ;
 *  - par token : KOLs (liste kolscan) et smart money qui ont tradé en 24 h, nombre d'acheteurs,
 *    et part des 10 plus gros holders (RPC Solana, sans les comptes de programmes : pools, courbes).
 * Ces chiffres servent aux filtres du Terminal et à Janus.
 */
import { PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/server";
import { solanaConnection } from "@/lib/solana/rpc";
import type { TerminalToken } from "@/lib/terminal";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;
const GT = "https://api.geckoterminal.com/api/v2";

export type TrackStats = { kols: number; smart: number; buyers: number; top10: number | null };

type GtTrade = { attributes: { block_timestamp: string; tx_hash: string; tx_from_address: string; from_token_address: string; to_token_address: string; volume_in_usd: string } };

/** Derniers trades d'un pool Solana pour ce token (au plus 300). */
async function poolTrades(pool: string, mint: string) {
  const r = await fetch(`${GT}/networks/solana/pools/${pool}/trades`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" }).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as { data?: GtTrade[] } | null;
  const out: { tx: string; wallet: string; mint: string; side: "buy" | "sell"; usd: number; ts: string }[] = [];
  for (const { attributes: a } of j?.data ?? []) {
    const buy = a.to_token_address === mint, sell = a.from_token_address === mint;
    if ((!buy && !sell) || !a.tx_from_address) continue;
    out.push({ tx: a.tx_hash, wallet: a.tx_from_address, mint, side: buy ? "buy" : "sell", usd: Number(a.volume_in_usd) || 0, ts: a.block_timestamp });
  }
  return out;
}

/** Part (en %) des 10 plus gros holders, sans les comptes tenus par un programme (pool, courbe de lancement). */
export async function top10Pct(mint: string): Promise<number | null> {
  try {
    const conn = solanaConnection();
    const key = new PublicKey(mint);
    const [largest, supply] = await Promise.all([conn.getTokenLargestAccounts(key), conn.getTokenSupply(key)]);
    const total = Number(supply.value.amount);
    if (!(total > 0)) return null;
    const accs = largest.value.slice(0, 20);
    const infos = await conn.getMultipleParsedAccounts(accs.map((a) => a.address));
    let sum = 0, n = 0;
    accs.forEach((a, i) => {
      if (n >= 10) return;
      const owner = (infos.value[i]?.data as { parsed?: { info?: { owner?: string } } } | undefined)?.parsed?.info?.owner;
      // Propriétaire hors de la courbe ed25519 = adresse de programme (pool, courbe, coffre) : pas un holder
      if (!owner || !PublicKey.isOnCurve(new PublicKey(owner).toBytes())) return;
      sum += Number(a.amount); n++;
    });
    return Math.round((sum / total) * 10000) / 100;
  } catch { return null; }
}

/** Garde les trades d'un token, puis recalcule ses chiffres (24 h). */
export async function trackToken(t: Pick<TerminalToken, "mint" | "pool">): Promise<TrackStats | null> {
  const trades = await poolTrades(t.pool, t.mint);
  if (trades === null) return null;
  const d = db();
  if (trades.length) await d.from("wallet_trades").upsert(trades, { onConflict: "tx,wallet,mint", ignoreDuplicates: true }).then(() => {}, () => {});
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data } = await d.from("wallet_trades").select("wallet, side").eq("mint", t.mint).gte("ts", since).limit(5000);
  const rows = (data ?? []) as { wallet: string; side: string }[];
  const wallets = [...new Set(rows.map((r) => r.wallet))];
  const buyers = new Set(rows.filter((r) => r.side === "buy").map((r) => r.wallet)).size;
  const [kol, smart, top10] = await Promise.all([
    wallets.length ? d.from("kol_wallets").select("address").in("address", wallets.slice(0, 1000)) : Promise.resolve({ data: [] }),
    wallets.length ? d.from("smart_wallets").select("wallet").in("wallet", wallets.slice(0, 1000)) : Promise.resolve({ data: [] }),
    top10Pct(t.mint),
  ]);
  const st: TrackStats = { kols: (kol.data ?? []).length, smart: (smart.data ?? []).length, buyers, top10 };
  await d.from("token_wallet_stats").upsert({ mint: t.mint, kols_24h: st.kols, smart_24h: st.smart, buyers_24h: st.buyers, top10_pct: st.top10, updated_at: new Date().toISOString() }, { onConflict: "mint" }).then(() => {}, () => {});
  return st;
}

/** Ajoute les chiffres de suivi déjà calculés aux tokens Solana d'une liste (sans appel externe). */
export async function attachTrack(tokens: TerminalToken[]): Promise<void> {
  const sol = tokens.filter((t) => (t.chain ?? "solana") === "solana" && !t.href);
  if (!sol.length) return;
  const { data } = await db().from("token_wallet_stats").select("mint, kols_24h, smart_24h, buyers_24h, top10_pct").in("mint", sol.map((t) => t.mint)).then((r: unknown) => r, () => ({ data: [] }));
  const m = new Map(((data ?? []) as { mint: string; kols_24h: number; smart_24h: number; buyers_24h: number; top10_pct: number | null }[]).map((r) => [r.mint, r]));
  for (const t of sol) {
    const r = m.get(t.mint);
    if (r) t.track = { kols: r.kols_24h, smart: r.smart_24h, buyers: r.buyers_24h, top10: r.top10_pct != null ? Number(r.top10_pct) : null };
  }
}
