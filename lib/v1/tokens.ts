/** Forme publique d'un token du Terminal pour l'API développeurs (avec le suivi des wallets d'OM). */
import type { TerminalToken } from "@/lib/terminal";

export function publicToken(t: TerminalToken) {
  return {
    mint: t.mint, chain: t.chain ?? "solana", symbol: t.symbol, name: t.name, logo: t.logo,
    price_usd: t.price, market_cap_usd: t.mcap, liquidity_usd: t.liquidity, volume_24h_usd: t.volume24h, volume_1h_usd: t.volume1h ?? null,
    change_5m_pct: t.change5m ?? null, change_1h_pct: t.change1h ?? null, change_6h_pct: t.change6h ?? null, change_24h_pct: t.change24h,
    created_at: t.createdAt, pool: t.pool, launchpad: t.dexId ?? null,
    txns: t.frames ?? null,
    socials: t.dex ? { website: t.dex.website, links: t.dex.socials, dex_paid: t.dex.paid, boosted: (t.dex.boost ?? 0) > 0 } : null,
    // Suivi d'OM sur 24 h : KOLs et smart money qui ont tradé, part des 10 plus gros holders, dev
    tracking: t.track ? {
      kols_24h: t.track.kols, smart_money_24h: t.track.smart, buyers_24h: t.track.buyers, top10_holding_pct: t.track.top10,
      dev: t.track.dev ?? null, dev_holding_pct: t.track.devHold ?? null, dev_launched: t.track.devLaunched ?? null, dev_migrated: t.track.devMigrated ?? null,
    } : null,
    url: `https://omdot.fun/terminal?mint=${t.mint}`,
  };
}
