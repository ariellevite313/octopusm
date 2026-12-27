/** Gains comptés pour les niveaux, relus en base (et sur la blockchain pour les frais de tokens). Serveur uniquement. */
import { allRows } from "@/lib/supabase/all-rows";
import { proveClaim, type ClaimToken } from "@/lib/claim-proof";
import { randomInt } from "node:crypto";
import { giftFor } from "@/lib/packs";
import { LEVELS_START, levelFor, shareOf } from "@/lib/earning-levels";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Row = Record<string, unknown>;
export type Earned = { tokens: number; markets: number; referral: number; total: number; before: number; level: number; base: number; launchedAt: string; pending: number };

const isEvm = (w: string) => /^0x[0-9a-fA-F]{40}$/.test(w);
export const levelWallet = (w: string) => (isEvm(w) ? w.toLowerCase() : w);

/** Parrainage direct seulement : trades et mises de filleuls. Pas le cashback, les partages de posts ni les apps partenaires. */
export function isDirectReferral(ref: unknown): boolean {
  const r = String(ref ?? "");
  return r.startsWith("trade:referral:") || isEvm(r) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(r);
}

/** Vérifie sur la blockchain les réclamations pas encore vérifiées de ce compte (quelques-unes par passage). */
async function verifyPending(db: Db, wallet: string, limit = 8): Promise<void> {
  const eq = isEvm(wallet) ? "ilike" : "eq";
  const { data } = await db.from("creator_fee_claims").select("id, tx_signature, token_id").eq("claim_type", "creator").is("verified_at", null)[eq]("wallet", wallet).order("claimed_at", { ascending: false }).limit(limit);
  const rows = (data ?? []) as { id: string; tx_signature: string; token_id: string }[];
  if (!rows.length) return;
  const { data: toks } = await db.from("launchpad_tokens").select("id, chain, pool_address, arc_launch_id, quote_asset, creator_wallet").in("id", [...new Set(rows.map((r) => r.token_id))]);
  const by = new Map(((toks ?? []) as (ClaimToken & { id: string })[]).map((t) => [t.id, t]));
  await Promise.all(rows.map(async (r) => {
    const t = by.get(r.token_id);
    const p = t ? await proveClaim(r.tx_signature, wallet, t) : null;
    if (p) await db.from("creator_fee_claims").update({ verified_usd: p.usd, tx_at: p.at, verify_note: p.note, verified_at: new Date().toISOString() }).eq("id", r.id).is("verified_at", null);
  }));
}

/** Lève une erreur si une lecture échoue : un niveau ne se calcule jamais sur des données incomplètes. */
export async function earnedOf(db: Db, rawWallet: string): Promise<Earned> {
  const wallet = levelWallet(rawWallet), eq = isEvm(wallet) ? "ilike" : "eq";
  const { data: cfg, error } = await db.from("level_config").select("launched_at").eq("id", 1).maybeSingle();
  if (error || !cfg) throw new Error(error?.message ?? "levels not installed");
  await verifyPending(db, wallet);
  const [claims, fees, refs] = await Promise.all([
    allRows<Row>(() => db.from("creator_fee_claims").select("id, verified_usd, verified_at, tx_at").eq("claim_type", "creator")[eq]("wallet", wallet).order("id")),
    // Part de créateur des marchés, en USDC (le CLT n'est pas compté : son prix bouge trop)
    allRows<Row>(() => db.from("mutuel_bets").select("id, payout_amount, created_at").eq("status", "creator_fee").eq("token", "usdc")[eq]("wallet_address", wallet).order("id")),
    allRows<Row>(() => db.from("referral_commissions").select("id, referred_wallet, amount_usdc, created_at").gt("amount_usdc", 0)[eq]("referrer_wallet", wallet).order("id")),
  ]);
  const t0 = Math.max(Date.parse(cfg.launched_at) || 0, Date.parse(LEVELS_START));
  const out = { tokens: 0, markets: 0, referral: 0, before: 0 };
  const add = (k: "tokens" | "markets" | "referral", v: unknown, at: unknown) => {
    const n = Number(v ?? 0);
    if (!(n > 0) || !Number.isFinite(n)) return;
    // Gagné avant le départ (ou date inconnue) : ne compte pas
    if (Date.parse(String(at ?? "")) >= t0) out[k] += n; else out.before += n;
  };
  for (const c of claims) add("tokens", c.verified_usd, c.tx_at);
  for (const f of fees) add("markets", f.payout_amount, f.created_at);
  for (const r of refs) if (isDirectReferral(r.referred_wallet)) add("referral", r.amount_usdc, r.created_at);
  const total = out.tokens + out.markets + out.referral;
  const level = levelFor(total);
  const base = -1; // tout le monde part de zéro : chaque niveau atteint donne sa prime
  await db.from("level_cache").upsert({ wallet, level, base, earned_usd: total, tokens_usd: out.tokens, markets_usd: out.markets, referral_usd: out.referral, updated_at: new Date().toISOString() }, { onConflict: "wallet" });
  // Un pack tiré au sort pour chaque niveau atteint : la base ne le donne qu'une fois, les tirages suivants sont ignorés
  if (level >= 0) {
    // Un souci avec les packs ne doit jamais bloquer le calcul du niveau
    try {
      const { error: eg } = await db.rpc("grant_level_packs", { p_wallet: wallet, p_packs: Array.from({ length: level + 1 }, () => giftFor(randomInt(0, 100))) });
      if (eg) console.error("[levels] packs", eg.message);
    } catch (e) { console.error("[levels] packs", (e as Error).message); }
  }
  return { ...out, total, level, base, launchedAt: new Date(t0).toISOString(), pending: claims.filter((c) => !c.verified_at).length };
}

/** Niveau affiché (badge) : dernier calcul, refait s'il a plus de `maxAgeMs`. -1 si indisponible. */
export async function cachedLevel(db: Db, rawWallet: string, maxAgeMs = 6 * 3_600_000): Promise<number> {
  const wallet = levelWallet(rawWallet);
  try {
    const { data } = await db.from("level_cache").select("level, updated_at").eq("wallet", wallet).maybeSingle();
    if (data && Date.now() - Date.parse(data.updated_at) < maxAgeMs) return Number(data.level);
    return (await earnedOf(db, wallet)).level;
  } catch { return -1; }
}

/** Part des frais d'un parrain selon son niveau de gains : 0,10 à 0,30. */
export const levelShare = async (db: Db, wallet: string) => shareOf(await cachedLevel(db, wallet)) / 100;

/** Tous les comptes qui ont des gains comptés, pour le suivi de l'admin. */
async function earningWallets(db: Db): Promise<string[]> {
  const [a, b, c] = await Promise.all([
    allRows<Row>(() => db.from("creator_fee_claims").select("id, wallet").eq("claim_type", "creator").order("id")),
    allRows<Row>(() => db.from("mutuel_bets").select("id, wallet_address").eq("status", "creator_fee").eq("token", "usdc").order("id")),
    allRows<Row>(() => db.from("referral_commissions").select("id, referrer_wallet, referred_wallet").gt("amount_usdc", 0).order("id")),
  ]);
  return [...new Set([...a.map((r) => r.wallet), ...b.map((r) => r.wallet_address), ...c.filter((r) => isDirectReferral(r.referred_wallet)).map((r) => r.referrer_wallet)].map((w) => levelWallet(String(w ?? ""))).filter(Boolean))];
}

/** Recalcule les comptes les plus anciens (30 par appel). Rend le nombre qu'il reste à recalculer. */
export async function refreshLevels(db: Db, maxAgeMs = 30 * 60_000, batch = 30): Promise<number> {
  const [all, cache] = await Promise.all([earningWallets(db), allRows<Row>(() => db.from("level_cache").select("wallet, updated_at").order("wallet"))]);
  const at = new Map(cache.map((r) => [String(r.wallet), Date.parse(String(r.updated_at))]));
  const old = all.filter((w) => Date.now() - (at.get(w) ?? 0) > maxAgeMs).sort((x, y) => (at.get(x) ?? 0) - (at.get(y) ?? 0));
  const now = old.slice(0, batch);
  for (let i = 0; i < now.length; i += 5) await Promise.all(now.slice(i, i + 5).map((w) => earnedOf(db, w).catch((e) => console.error("[levels] refresh", (e as Error).message))));
  return old.length - now.length;
}
