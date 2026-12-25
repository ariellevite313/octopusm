/**
 * GET /api/terminal/stats?chain=…&mint=…
 * Chiffres d'un token pour l'onglet « À propos » du Terminal : prix, capitalisation, volume 24 h,
 * liquidité, variation 24 h, date de création de la pool. DexScreener d'abord, GeckoTerminal en repli.
 */
import { realCapOf } from "@/lib/terminal";
import { NextResponse } from "next/server";
import { findLogo, GT_NET, type TerminalChain } from "@/lib/terminal";
import { SOL_MINT } from "@/lib/swap/core";
import { coinMarketCap } from "@/lib/terminal-crypto";
import { dexInfoOf, dexPaidCheck, type DsPair as DsFull } from "@/lib/dexscreener";

export const revalidate = 60;

const DS: Partial<Record<TerminalChain, string>> = {
  solana: "solana", base: "base", bnb: "bsc", hyperliquid: "hyperevm", ethereum: "ethereum",
  arbitrum: "arbitrum", polygon: "polygon", avalanche: "avalanche", ink: "ink",
};

type Stats = { symbol?: string | null; name?: string | null; logo?: string | null; price: number | null; mcap: number | null; volume24h: number | null; liquidity: number | null; change24h: number | null; createdAt: string | null; pool: string | null; dex?: { paid: boolean | null; boost: number; website: string | null; socials: { type: string; url: string }[] } };
const num = (v: unknown) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? n : null; };
const cap = (v: unknown) => { const n = num(v); return n != null && n > 0 ? n : null; };

type DsPair = {
  pairAddress?: string; baseToken?: { address?: string; symbol?: string; name?: string }; info?: { imageUrl?: string }; priceUsd?: string; marketCap?: number; fdv?: number;
  volume?: { h24?: number }; liquidity?: { usd?: number }; priceChange?: { h24?: number }; pairCreatedAt?: number;
};

async function fromDex(chain: TerminalChain, mint: string): Promise<Stats | null> {
  const ds = DS[chain];
  if (!ds) return null;
  const r = await fetch(`https://api.dexscreener.com/tokens/v1/${ds}/${mint}`, { signal: AbortSignal.timeout(7000), next: { revalidate: 60 } });
  if (!r.ok) return null;
  const pairs = ((await r.json()) as DsPair[] | null) ?? [];
  const lower = mint.toLowerCase();
  const mine = pairs.filter((p) => (p.baseToken?.address ?? "").toLowerCase() === lower);
  if (!mine.length) return null;
  // La pool la plus liquide donne le prix et la variation ; la liquidité et le volume sont additionnés sur toutes les pools
  const best = [...mine].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  const liquidity = mine.reduce((s, p) => s + (p.liquidity?.usd ?? 0), 0);
  const volume = mine.reduce((s, p) => s + (p.volume?.h24 ?? 0), 0);
  const oldest = mine.map((p) => p.pairCreatedAt ?? 0).filter((x) => x > 0).sort((a, b) => a - b)[0];
  const info = dexInfoOf(mine as DsFull[]);
  const paid = await dexPaidCheck(chain, mint).catch(() => null);
  return {
    symbol: best.baseToken?.symbol ?? null, name: best.baseToken?.name ?? null, logo: mine.find((p) => p.info?.imageUrl)?.info?.imageUrl ?? null,
    dex: { paid: paid ?? (info.paid || null), boost: info.boost, website: info.website, socials: info.socials },
    price: num(best.priceUsd), mcap: cap(best.marketCap) ?? cap(best.fdv), volume24h: volume || null, liquidity: liquidity || null,
    change24h: num(best.priceChange?.h24), createdAt: oldest ? new Date(oldest).toISOString() : null, pool: best.pairAddress ?? null,
  };
}

async function fromGecko(chain: TerminalChain, mint: string): Promise<Stats | null> {
  const net = GT_NET[chain];
  if (!net) return null;
  const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${net}/tokens/${mint}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(7000), next: { revalidate: 120 } });
  if (!r.ok) return null;
  const a = ((await r.json()) as { data?: { attributes?: Record<string, unknown> } }).data?.attributes;
  if (!a) return null;
  return {
    symbol: typeof a.symbol === "string" ? a.symbol : null, name: typeof a.name === "string" ? a.name : null,
    logo: typeof a.image_url === "string" && a.image_url.startsWith("http") ? a.image_url : null,
    price: num(a.price_usd), mcap: cap(a.market_cap_usd) ?? cap(a.fdv_usd), volume24h: num((a.volume_usd as { h24?: string } | undefined)?.h24),
    liquidity: num(a.total_reserve_in_usd), change24h: null, createdAt: null, pool: null,
  };
}

/** Token lancé sur OM (Solana) : logo, nom, symbole, prix et pool enregistrés par OM. */
async function omToken(mint: string): Promise<{ ticker: string; name: string; logo_url: string | null; price_usd: number | null; pool_address: string | null } | null> {
  if (mint.startsWith("0x")) return null;
  const { createAdminClient } = await import("@/lib/supabase/server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (createAdminClient() as any).from("launchpad_tokens").select("ticker, name, logo_url, price_usd, pool_address, is_hidden").eq("mint_address", mint).maybeSingle();
  return data && !data.is_hidden ? data : null;
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const chain = (u.searchParams.get("chain") ?? "solana") as TerminalChain;
  const mint = u.searchParams.get("mint") ?? "";
  if (!/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(mint)) return NextResponse.json({ stats: null }, { status: 400 });
  const [dex, gecko, om] = await Promise.all([fromDex(chain, mint).catch(() => null), fromGecko(chain, mint).catch(() => null), omToken(mint).catch(() => null)]);
  if (!dex && !gecko && !om) return NextResponse.json({ stats: null });
  // Token lancé sur OM : son logo, son nom et sa pool OM passent avant (DexScreener et GeckoTerminal ne les ont pas toujours)
  const s: Stats = {
    symbol: om?.ticker ?? dex?.symbol ?? gecko?.symbol ?? null, name: om?.name ?? dex?.name ?? gecko?.name ?? null, logo: om?.logo_url ?? dex?.logo ?? gecko?.logo ?? findLogo(chain, mint),
    price: dex?.price ?? gecko?.price ?? (om?.price_usd != null && Number(om.price_usd) > 0 ? Number(om.price_usd) : null),
    mcap: dex?.mcap ?? gecko?.mcap ?? null,
    volume24h: dex?.volume24h ?? gecko?.volume24h ?? null,
    liquidity: dex?.liquidity ?? gecko?.liquidity ?? null,
    change24h: dex?.change24h ?? null,
    createdAt: dex?.createdAt ?? null,
    pool: dex?.pool ?? om?.pool_address ?? null,
    dex: dex?.dex,
  };
  // SOL : la « capitalisation » des pools de SOL enveloppé ne veut rien dire, la liste CoinGecko donne la vraie
  if (mint === SOL_MINT) s.mcap = await coinMarketCap("solana");
  // Pareil pour PEPE, DOGE et les autres grandes cryptos wrappées : la vraie capitalisation de l'actif
  else { const real = await realCapOf(mint).catch(() => null); if (real) s.mcap = real; }
  return NextResponse.json({ stats: s }, { headers: { "Cache-Control": "public, s-maxage=60" } });
}
