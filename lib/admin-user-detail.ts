/**
 * Fiche complète d'un utilisateur pour l'admin : identité, connexions, activité, argent, Omero, parrainage, modération.
 * Jamais le contenu des messages privés, des groupes ni des chaînes : l'admin voit seulement à combien de groupes et chaînes
 * la personne appartient. Chaque chiffre est lu à part : une table absente donne « - » sans casser la page.
 */
import { createAdminClient } from "@/lib/supabase/server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function count(q: PromiseLike<{ count: number | null; error?: unknown }>): Promise<number | null> {
  try { const r = await q; return r.error ? null : r.count ?? 0; } catch { return null; }
}
async function one<T>(q: PromiseLike<{ data: T | null; error?: unknown }>): Promise<T | null> {
  try { const r = await q; return r.error ? null : r.data; } catch { return null; }
}
async function sum(q: PromiseLike<{ data: unknown[] | null; error?: unknown }>, key: string): Promise<number | null> {
  try { const r = await q; if (r.error) return null; return (r.data ?? []).reduce((a: number, x) => a + Number((x as Record<string, unknown>)[key] ?? 0), 0); } catch { return null; }
}

export async function getUserDetail(address: string) {
  const db: Db = createAdminClient();
  // Adresses 0x : enregistrées avec ou sans majuscules selon les tables (aucun joker possible dans une adresse)
  const is = /^0x[0-9a-fA-F]{40}$/.test(address) ? "ilike" : "eq";
  const c = (t: string) => db.from(t).select("*", { count: "exact", head: true });
  const [wallet, octo, banned, xLink, amb, referrer, aiWallets] = await Promise.all([
    one<Record<string, unknown>>(db.from("wallets").select("*")[is]("address", address).maybeSingle()),
    one<{ total_octo: number }>(db.from("leaderboard_octo").select("total_octo")[is]("wallet_address", address).maybeSingle()),
    one<{ reason: string | null; created_at: string }>(db.from("banned_wallets").select("reason, created_at")[is]("wallet", address).maybeSingle()),
    one<{ x_username: string | null; created_at: string }>(db.from("x_links").select("x_username, created_at")[is]("wallet_address", address).maybeSingle()),
    one<{ active: boolean; approved_at: string }>(db.from("ambassadors").select("active, approved_at")[is]("wallet", address).maybeSingle()),
    one<{ referrer_wallet: string }>(db.from("referrals").select("referrer_wallet")[is]("referred_wallet", address).maybeSingle()),
    one<{ name: string | null; sol_address: string; evm_address: string; paused?: boolean }[]>(db.from("agent_wallets").select("name, sol_address, evm_address, paused")[is]("owner", address)),
  ]);
  if (!wallet) return null;
  const [posts, hiddenPosts, replies, likes, followers, following, communities, chats, tokens, poolBets, poolStaked, swaps, swapVolume,
    tipsSent, tipsReceived, warrenSent, warrenReceived, referred, reportsAgainst, reportsMade, bookmarks] = await Promise.all([
    count(c("posts")[is]("author", address).is("repost_of", null)),
    count(c("posts")[is]("author", address).eq("hidden", true)),
    count(c("post_replies")[is]("author", address)),
    count(c("post_likes")[is]("wallet", address)),
    count(c("follows")[is]("following", address)),
    count(c("follows")[is]("follower", address)),
    count(c("community_members")[is]("wallet", address)),
    count(c("chat_members")[is]("wallet", address)),
    count(c("launchpad_tokens")[is]("creator_wallet", address)),
    count(c("mutuel_bets")[is]("wallet_address", address)),
    sum(db.from("mutuel_bets").select("amount")[is]("wallet_address", address).limit(5000), "amount"),
    count(c("swaps")[is]("wallet", address)),
    sum(db.from("swaps").select("volume_usd")[is]("wallet", address).limit(10000), "volume_usd"),
    sum(db.from("post_tips").select("amount")[is]("sender", address).limit(5000), "amount"),
    sum(db.from("post_tips").select("amount")[is]("recipient", address).limit(5000), "amount"),
    sum(db.from("warren_tips").select("amount")[is]("sender", address).limit(5000), "amount"),
    sum(db.from("warren_tips").select("amount")[is]("recipient", address).limit(5000), "amount"),
    count(c("referrals")[is]("referrer_wallet", address)),
    count(db.from("post_reports").select("id, posts!inner(author)", { count: "exact", head: true })[is]("posts.author", address)),
    count(c("post_reports")[is]("reporter", address)),
    count(c("post_bookmarks")[is]("wallet", address)),
  ]);
  type Rows = Record<string, unknown>[];
  const list = async (q: PromiseLike<{ data: Rows | null; error?: unknown }>) => (await one<Rows>(q)) ?? [];
  const [level, bonuses, lastTokens, lastSwaps, lastBets, withdrawals] = await Promise.all([
    one<{ level: number; earned_usd: number; tokens_usd: number; markets_usd: number; referral_usd: number }>(db.from("level_cache").select("level, earned_usd, tokens_usd, markets_usd, referral_usd")[is]("wallet", address).maybeSingle()),
    list(db.from("level_claims").select("id, amount_usd, coin, status, created_at")[is]("wallet", address).order("created_at", { ascending: false }).limit(10)),
    list(db.from("launchpad_tokens").select("id, name, ticker, chain, status, created_at")[is]("creator_wallet", address).order("created_at", { ascending: false }).limit(10)),
    list(db.from("swaps").select("id, chain, side, volume_usd, traded_mint, created_at")[is]("wallet", address).order("created_at", { ascending: false }).limit(10)),
    list(db.from("mutuel_bets").select("id, amount, token, status, payout_amount, created_at")[is]("wallet_address", address).order("created_at", { ascending: false }).limit(10)),
    list(db.from("withdrawal_requests").select("id, amount, token, status, created_at")[is]("wallet_address", address).order("created_at", { ascending: false }).limit(10)),
  ]);
  return {
    level, bonuses, lastTokens, lastSwaps, lastBets, withdrawals,
    wallet, omero: octo?.total_octo ?? 0, banned, xLink, ambassador: amb, referrer: referrer?.referrer_wallet ?? null, aiWallets: aiWallets ?? [],
    counts: { posts, hiddenPosts, replies, likes, followers, following, communities, chats, tokens, poolBets, poolStaked, swaps, swapVolume,
      tipsSent, tipsReceived, warrenSent, warrenReceived, referred, reportsAgainst, reportsMade, bookmarks },
  };
}
