/**
 * Squads autour d'un token (hors hackathon).
 *  - Créer : 1 000 Omero et au moins 10 $ du token (l'admin : gratuit et sans token, squad « officielle »).
 *  - Rejoindre : au moins 1 $ du token.
 *  - Les avoirs sont revérifiés toutes les 30 min : qui a tout vendu quitte la squad ; si c'est le créateur,
 *    il perd le contrôle, qui passe au plus gros détenteur (le créateur d'une squad officielle n'est pas concerné).
 * Tokens Solana pour l'instant.
 */
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";
import { createAdminClient } from "@/lib/supabase/server";

/** Prix du token : Jupiter, sinon notre base (token OM encore sur la bonding curve, comme $WARREN). */
export async function squadPrice(mint: string): Promise<number | null> {
  const p = (await jupTokens([mint]).catch(() => new Map())).get(mint)?.usdPrice ?? null;
  if (p != null && p > 0) return p;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data } = await db.from("launchpad_tokens").select("price_usd").eq("mint_address", mint).limit(1).maybeSingle().then((r: unknown) => r, () => ({ data: null }));
  return data?.price_usd != null && Number(data.price_usd) > 0 ? Number(data.price_usd) : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export const SQUAD_COST = 100;
export const SQUAD_MIN_USD = 1;
export const SQUAD_CREATE_MIN_USD = 10;
const RECHECK_MS = 10 * 60_000;

/** Squad ouverte à tous (colonne open_join, migration 20270122) : on rejoint sans détenir le token et on n'est jamais retiré. */
export async function isOpenSquad(db: Db, id: string): Promise<boolean> {
  const { data, error } = await db.from("squads").select("open_join").eq("id", id).maybeSingle();
  return !error && !!data?.open_join;
}

export type TokenSquad = {
  id: string; name: string; description: string; mint: string; symbol: string | null; logo: string | null; creator: string | null; official: boolean; created_at: string;
  members: number; valueUsd: number; banner?: string | null;
};
export type TokenSquadMember = { wallet: string; name: string; avatar: string; heldUsd: number; followers: number; creator: boolean };

export const isSolMint = (m: string) => { try { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m) && !!new PublicKey(m); } catch { return false; } };
export const validName = (n: string) => /^[\p{L}\p{N} ._-]{3,24}$/u.test(n.trim());

/** Ce que le wallet détient du token : quantité et valeur en $ (null si le réseau ne répond pas). */
export async function holding(wallet: string, mint: string, price?: number | null): Promise<{ amount: number; usd: number } | null> {
  if (wallet.startsWith("0x")) return { amount: 0, usd: 0 };
  try {
    const [accs, p] = await Promise.all([
      solanaConnection().getParsedTokenAccountsByOwner(new PublicKey(wallet), { mint: new PublicKey(mint) }),
      price != null ? Promise.resolve(price) : squadPrice(mint),
    ]);
    let ui = 0;
    for (const a of accs.value) ui += Number((a.account.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } }).parsed?.info?.tokenAmount?.uiAmount ?? 0);
    return { amount: ui, usd: p ? ui * p : 0 };
  } catch { return null; }
}
/** Met à jour tout de suite ce que ce membre détient (après un achat, sans attendre la revérification). */
export async function refreshMember(db: Db, squadId: string, mint: string, wallet: string) {
  const h = await holding(wallet, mint);
  if (h) await db.from("squad_members").update({ held_usd: h.usd, checked_at: new Date().toISOString() }).eq("squad_id", squadId).eq("wallet", wallet);
}
export const heldUsd = async (wallet: string, mint: string, price?: number | null) => (await holding(wallet, mint, price))?.usd ?? null;

/**
 * Revérifie les membres dont le contrôle date (au plus 40 à la fois). Qui a tout vendu quitte la squad ;
 * si c'est le créateur (squad non officielle), le contrôle passe au plus gros détenteur restant.
 */
export async function recheckMembers(db: Db, squadId: string, mint: string, creator: string | null, official: boolean) {
  // Squad ouverte et créateur d'une squad officielle : jamais retirés, mais leurs avoirs sont quand même remis à jour
  const open = await isOpenSquad(db, squadId);
  const { data } = await db.from("squad_members").select("wallet, checked_at").eq("squad_id", squadId).lt("checked_at", new Date(Date.now() - RECHECK_MS).toISOString()).limit(40);
  const rows = (data ?? []) as { wallet: string }[];
  if (!rows.length) return;
  const price = await squadPrice(mint);
  let creatorLeft = false;
  await Promise.all(rows.map(async (r) => {
    const h = await holding(r.wallet, mint, price);
    if (h == null) return; // réseau saturé : on réessaiera
    const keep = open || (official && r.wallet === creator);
    if (h.amount <= 0 && !keep) {
      await db.from("squad_members").delete().eq("squad_id", squadId).eq("wallet", r.wallet);
      await db.from("wallets").update({ profile_token_squad: null }).eq("address", r.wallet).eq("profile_token_squad", squadId);
      if (r.wallet === creator) creatorLeft = true;
    } else await db.from("squad_members").update({ held_usd: h.usd, checked_at: new Date().toISOString() }).eq("squad_id", squadId).eq("wallet", r.wallet);
  }));
  if (creatorLeft) {
    const { data: top } = await db.from("squad_members").select("wallet").eq("squad_id", squadId).order("held_usd", { ascending: false }).limit(1).maybeSingle();
    await db.from("squads").update({ creator: top?.wallet ?? null }).eq("id", squadId);
  }
}

/** Liste des squads, les plus peuplées d'abord. */
export async function listSquads(db: Db, limit = 60): Promise<TokenSquad[]> {
  const { data: sq } = await db.from("squads").select("id, name, description, mint, symbol, logo_url, creator, official, created_at").eq("hidden", false).order("created_at", { ascending: false }).limit(300);
  const rows = (sq ?? []) as { id: string; name: string; description: string; mint: string; symbol: string | null; logo_url: string | null; creator: string | null; official: boolean; created_at: string }[];
  if (!rows.length) return [];
  const { data: m } = await db.from("squad_members").select("squad_id, held_usd").in("squad_id", rows.map((r) => r.id)).limit(50_000);
  const agg = new Map<string, { n: number; v: number }>();
  for (const x of (m ?? []) as { squad_id: string; held_usd: number }[]) { const a = agg.get(x.squad_id) ?? { n: 0, v: 0 }; a.n++; a.v += Number(x.held_usd) || 0; agg.set(x.squad_id, a); }
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, mint: r.mint, symbol: r.symbol, logo: r.logo_url, creator: r.creator, official: !!r.official, created_at: r.created_at, members: agg.get(r.id)?.n ?? 0, valueUsd: agg.get(r.id)?.v ?? 0 }))
    .sort((a, b) => b.members - a.members || b.valueUsd - a.valueUsd).slice(0, limit);
}

/** Une squad avec ses membres (photo, nom, abonnés, avoirs). */
export async function loadTokenSquad(db: Db, id: string): Promise<{ squad: TokenSquad; members: TokenSquadMember[] } | null> {
  await db.from("squads").select("id, mint, creator, official").eq("id", id).maybeSingle()
    .then(({ data: q }: { data: { mint: string; creator: string | null; official: boolean } | null }) => q && recheckMembers(db, id, q.mint, q.creator, !!q.official))
    .catch(() => {});
  // Relu après la vérification (le créateur a pu changer)
  // banner_url peut ne pas encore exister (migration 20270121) : lecture sans elle dans ce cas
  let { data: s, error: se } = await db.from("squads").select("id, name, description, mint, symbol, logo_url, banner_url, creator, official, created_at, hidden").eq("id", id).maybeSingle();
  if (se) ({ data: s } = await db.from("squads").select("id, name, description, mint, symbol, logo_url, creator, official, created_at, hidden").eq("id", id).maybeSingle());
  if (!s || s.hidden) return null;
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
    squad: { id: s.id, name: s.name, description: s.description, mint: s.mint, symbol: s.symbol, logo: s.logo_url, banner: s.banner_url ?? null, creator: s.creator, official: !!s.official, created_at: s.created_at, members: members.length, valueUsd: members.reduce((n, x) => n + x.heldUsd, 0) },
    members,
  };
}
