/**
 * Classement des traders d'OM (façon « Classement » des apps de trading) : gains réalisés sur la période,
 * calculés sur les swaps faits sur OM. Gain d'une vente = montant de la vente moins le coût moyen d'achat
 * des tokens vendus (achats faits sur OM). Les ventes de tokens jamais achetés sur OM ne comptent pas.
 */
import { getProfiles } from "@/lib/profiles";
import { jupTokens } from "@/lib/bags";
import { avatarOr } from "@/lib/default-avatar";
import { listSquads } from "@/lib/squads";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type BoardPeriod = "24h" | "7d" | "30d" | "all";
export type BoardChain = "all" | "solana" | "arc";
export const BOARD_PERIODS: BoardPeriod[] = ["24h", "7d", "30d", "all"];
const HOURS: Record<BoardPeriod, number | null> = { "24h": 24, "7d": 168, "30d": 720, all: null };

export type BoardSquad = { id: string; name: string; logo: string | null };
export type BoardEntry = {
  rank: number; wallet: string; name: string; username: string | null; avatar: string;
  pnlUsd: number; tokens: string[]; tokenCount: number; squad: BoardSquad | null;
};
export type BoardClan = { id: string; name: string; logo: string | null; members: number; valueUsd: number; faces: string[] };

type Sell = { wallet: string; traded_mint: string; in_amount: string | number; volume_usd: number | null; chain: string };
type Buy = { wallet: string; traded_mint: string; out_amount: string | number; volume_usd: number | null };

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export async function buildTraderBoard(db: Db, period: BoardPeriod, chain: BoardChain): Promise<BoardEntry[]> {
  const h = HOURS[period];
  let q = db.from("swaps").select("wallet, traded_mint, in_amount, volume_usd, chain").eq("side", "sell").not("volume_usd", "is", null).order("created_at", { ascending: false }).limit(20_000);
  if (h) q = q.gte("created_at", new Date(Date.now() - h * 3600_000).toISOString());
  if (chain !== "all") q = q.eq("chain", chain);
  const { data: sellRows } = await q;
  const sells = (sellRows ?? []) as Sell[];
  if (!sells.length) return [];

  // Coût moyen d'achat par wallet et token (tous les achats faits sur OM)
  const wallets = [...new Set(sells.map((s) => s.wallet))];
  const cost = new Map<string, { usd: number; raw: number }>();
  for (const part of chunk(wallets, 150)) {
    const { data } = await db.from("swaps").select("wallet, traded_mint, out_amount, volume_usd").eq("side", "buy").in("wallet", part).not("volume_usd", "is", null).limit(50_000);
    for (const b of (data ?? []) as Buy[]) {
      const k = `${b.wallet}:${b.traded_mint}`, c = cost.get(k) ?? { usd: 0, raw: 0 };
      c.usd += Number(b.volume_usd) || 0; c.raw += Number(b.out_amount) || 0; cost.set(k, c);
    }
  }

  const per = new Map<string, { pnl: number; byMint: Map<string, number> }>();
  for (const s of sells) {
    const c = cost.get(`${s.wallet}:${s.traded_mint}`);
    if (!c || !(c.raw > 0)) continue;
    const g = (Number(s.volume_usd) || 0) - (Number(s.in_amount) || 0) * (c.usd / c.raw);
    if (!Number.isFinite(g)) continue;
    const w = per.get(s.wallet) ?? { pnl: 0, byMint: new Map() };
    w.pnl += g; w.byMint.set(s.traded_mint, (w.byMint.get(s.traded_mint) ?? 0) + g);
    per.set(s.wallet, w);
  }
  const ranked = [...per.entries()].sort((a, b) => b[1].pnl - a[1].pnl).slice(0, 100);
  if (!ranked.length) return [];

  const top = ranked.map(([w]) => w);
  const mints = [...new Set(ranked.flatMap(([, v]) => [...v.byMint.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => m)))];
  const [profiles, logos, squads] = await Promise.all([
    getProfiles(db, top).catch(() => new Map()),
    jupTokens(mints.slice(0, 300)).catch(() => new Map()),
    walletSquads(db, top),
  ]);
  const { data: names } = await db.from("wallets").select("address, username").in("address", top);
  const uname = new Map(((names ?? []) as { address: string; username: string | null }[]).map((r) => [r.address, r.username]));
  return ranked.map(([w, v], i) => {
    const p = profiles.get(w);
    const ms = [...v.byMint.entries()].sort((a, b) => b[1] - a[1]);
    return {
      rank: i + 1, wallet: w, name: p?.name ?? `${w.slice(0, 4)}…${w.slice(-4)}`, username: uname.get(w) ?? null, avatar: avatarOr(p?.avatar_src ?? null),
      pnlUsd: Math.round(v.pnl * 100) / 100,
      tokens: ms.slice(0, 3).map(([m]) => logos.get(m)?.icon ?? "").filter(Boolean),
      tokenCount: ms.length, squad: squads.get(w) ?? null,
    };
  });
}

/** Squad affichée pour chaque wallet : celle choisie sur son profil, sinon la première rejointe. */
async function walletSquads(db: Db, wallets: string[]): Promise<Map<string, BoardSquad>> {
  const out = new Map<string, BoardSquad>();
  if (!wallets.length) return out;
  const [{ data: pick }, { data: mem }] = await Promise.all([
    db.from("wallets").select("address, profile_token_squad").in("address", wallets).not("profile_token_squad", "is", null),
    db.from("squad_members").select("wallet, squad_id").in("wallet", wallets).limit(5000),
  ]);
  const want = new Map<string, string>();
  for (const r of (mem ?? []) as { wallet: string; squad_id: string }[]) if (!want.has(r.wallet)) want.set(r.wallet, r.squad_id);
  for (const r of (pick ?? []) as { address: string; profile_token_squad: string }[]) want.set(r.address, r.profile_token_squad);
  const ids = [...new Set(want.values())];
  if (!ids.length) return out;
  const { data: sq } = await db.from("squads").select("id, name, logo_url, hidden").in("id", ids);
  const byId = new Map(((sq ?? []) as { id: string; name: string; logo_url: string | null; hidden: boolean }[]).filter((s) => !s.hidden).map((s) => [s.id, { id: s.id, name: s.name, logo: s.logo_url }]));
  for (const [w, id] of want) { const s = byId.get(id); if (s) out.set(w, s); }
  return out;
}

/** Squads mises en avant (« clans ») : les plus grosses, avec trois visages de membres. */
export async function boardClans(db: Db): Promise<BoardClan[]> {
  const list = (await listSquads(db, 12).catch(() => [])).sort((a, b) => b.valueUsd - a.valueUsd || b.members - a.members);
  if (!list.length) return [];
  const { data: m } = await db.from("squad_members").select("squad_id, wallet, held_usd").in("squad_id", list.map((s) => s.id)).order("held_usd", { ascending: false }).limit(2000);
  const faces = new Map<string, string[]>();
  for (const r of (m ?? []) as { squad_id: string; wallet: string }[]) { const a = faces.get(r.squad_id) ?? []; if (a.length < 3) a.push(r.wallet); faces.set(r.squad_id, a); }
  const profiles = await getProfiles(db, [...faces.values()].flat()).catch(() => new Map());
  return list.map((s) => ({ id: s.id, name: s.name, logo: s.logo, members: s.members, valueUsd: Math.round(s.valueUsd * 100) / 100, faces: (faces.get(s.id) ?? []).map((w) => avatarOr(profiles.get(w)?.avatar_src ?? null)) }));
}
