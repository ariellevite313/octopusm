/**
 * Squads autour d'un token (hors hackathon). Créer une squad coûte 10 000 Omero ; on la rejoint en détenant
 * au moins 10 $ du token. Les avoirs des membres sont revérifiés régulièrement : sous 10 $, on quitte la squad.
 * Tokens Solana pour l'instant.
 */
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export const SQUAD_COST = 10_000;
export const SQUAD_MIN_USD = 10;
const RECHECK_MS = 30 * 60_000;

export type TokenSquad = {
  id: string; name: string; description: string; mint: string; symbol: string | null; logo: string | null; creator: string; created_at: string;
  members: number; valueUsd: number;
};
export type TokenSquadMember = { wallet: string; name: string; avatar: string; heldUsd: number; followers: number; creator: boolean };

export const isSolMint = (m: string) => { try { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m) && !!new PublicKey(m); } catch { return false; } };
export const validName = (n: string) => /^[\p{L}\p{N} ._-]{3,24}$/u.test(n.trim());

/** Valeur en $ de ce que le wallet détient du token (null si le réseau ne répond pas). */
export async function heldUsd(wallet: string, mint: string, price?: number | null): Promise<number | null> {
  if (wallet.startsWith("0x")) return 0;
  try {
    const [accs, p] = await Promise.all([
      solanaConnection().getParsedTokenAccountsByOwner(new PublicKey(wallet), { mint: new PublicKey(mint) }),
      price != null ? Promise.resolve(price) : jupTokens([mint]).then((m) => m.get(mint)?.usdPrice ?? null),
    ]);
    let ui = 0;
    for (const a of accs.value) ui += Number((a.account.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } }).parsed?.info?.tokenAmount?.uiAmount ?? 0);
    return p ? ui * p : 0;
  } catch { return null; }
}

/** Revérifie les membres dont le contrôle date (au plus 40 à la fois) ; ceux sous 10 $ quittent la squad. */
export async function recheckMembers(db: Db, squadId: string, mint: string) {
  const { data } = await db.from("squad_members").select("wallet, checked_at").eq("squad_id", squadId).lt("checked_at", new Date(Date.now() - RECHECK_MS).toISOString()).limit(40);
  const rows = (data ?? []) as { wallet: string }[];
  if (!rows.length) return;
  const price = (await jupTokens([mint])).get(mint)?.usdPrice ?? null;
  if (!price) return;
  await Promise.all(rows.map(async (r) => {
    const usd = await heldUsd(r.wallet, mint, price);
    if (usd == null) return; // réseau saturé : on réessaiera
    if (usd < SQUAD_MIN_USD) await db.from("squad_members").delete().eq("squad_id", squadId).eq("wallet", r.wallet);
    else await db.from("squad_members").update({ held_usd: usd, checked_at: new Date().toISOString() }).eq("squad_id", squadId).eq("wallet", r.wallet);
  }));
}

/** Liste des squads, les plus peuplées d'abord. */
export async function listSquads(db: Db, limit = 60): Promise<TokenSquad[]> {
  const { data: sq } = await db.from("squads").select("id, name, description, mint, symbol, logo_url, creator, created_at").eq("hidden", false).order("created_at", { ascending: false }).limit(300);
  const rows = (sq ?? []) as { id: string; name: string; description: string; mint: string; symbol: string | null; logo_url: string | null; creator: string; created_at: string }[];
  if (!rows.length) return [];
  const { data: m } = await db.from("squad_members").select("squad_id, held_usd").in("squad_id", rows.map((r) => r.id)).limit(50_000);
  const agg = new Map<string, { n: number; v: number }>();
  for (const x of (m ?? []) as { squad_id: string; held_usd: number }[]) { const a = agg.get(x.squad_id) ?? { n: 0, v: 0 }; a.n++; a.v += Number(x.held_usd) || 0; agg.set(x.squad_id, a); }
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, mint: r.mint, symbol: r.symbol, logo: r.logo_url, creator: r.creator, created_at: r.created_at, members: agg.get(r.id)?.n ?? 0, valueUsd: agg.get(r.id)?.v ?? 0 }))
    .sort((a, b) => b.members - a.members || b.valueUsd - a.valueUsd).slice(0, limit);
}

/** Une squad avec ses membres (photo, nom, abonnés, avoirs). */
export async function loadTokenSquad(db: Db, id: string): Promise<{ squad: TokenSquad; members: TokenSquadMember[] } | null> {
  const { data: s } = await db.from("squads").select("id, name, description, mint, symbol, logo_url, creator, created_at, hidden").eq("id", id).maybeSingle();
  if (!s || s.hidden) return null;
  await recheckMembers(db, id, s.mint).catch(() => {});
  const { data: m } = await db.from("squad_members").select("wallet, held_usd").eq("squad_id", id).order("held_usd", { ascending: false }).limit(500);
  const rows = (m ?? []) as { wallet: string; held_usd: number }[];
  const wallets = rows.map((r) => r.wallet);
  const profiles = wallets.length ? await getProfiles(db, wallets).catch(() => new Map()) : new Map();
  const followers = new Map<string, number>();
  if (wallets.length) {
    const { data: fl } = await db.from("follows").select("following").in("following", wallets).limit(20_000);
    for (const r of (fl ?? []) as { following: string }[]) followers.set(r.following, (followers.get(r.following) ?? 0) + 1);
  }
  const members = rows.map((r) => {
    const p = profiles.get(r.wallet);
    return { wallet: r.wallet, name: p?.name ?? `${r.wallet.slice(0, 4)}…${r.wallet.slice(-4)}`, avatar: avatarOr(p?.avatar_src ?? null), heldUsd: Number(r.held_usd) || 0, followers: followers.get(r.wallet) ?? 0, creator: r.wallet === s.creator };
  }).sort((a, b) => Number(b.creator) - Number(a.creator) || b.heldUsd - a.heldUsd);
  return {
    squad: { id: s.id, name: s.name, description: s.description, mint: s.mint, symbol: s.symbol, logo: s.logo_url, creator: s.creator, created_at: s.created_at, members: members.length, valueUsd: members.reduce((n, x) => n + x.heldUsd, 0) },
    members,
  };
}
