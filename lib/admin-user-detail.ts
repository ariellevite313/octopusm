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
  const c = (t: string) => db.from(t).select("*", { count: "exact", head: true });
  const [wallet, octo, banned, xLink, amb, referrer, aiWallets] = await Promise.all([
    one<Record<string, unknown>>(db.from("wallets").select("*").eq("address", address).maybeSingle()),
    one<{ total_octo: number }>(db.from("leaderboard_octo").select("total_octo").eq("wallet_address", address).maybeSingle()),
    one<{ reason: string | null; created_at: string }>(db.from("banned_wallets").select("reason, created_at").eq("wallet", address).maybeSingle()),
    one<{ x_username: string | null; created_at: string }>(db.from("x_links").select("x_username, created_at").eq("wallet_address", address).maybeSingle()),
    one<{ active: boolean; approved_at: string }>(db.from("ambassadors").select("active, approved_at").eq("wallet", address).maybeSingle()),
    one<{ referrer_wallet: string }>(db.from("referrals").select("referrer_wallet").eq("referred_wallet", address).maybeSingle()),
    one<{ name: string | null; sol_address: string; evm_address: string; paused?: boolean }[]>(db.from("agent_wallets").select("name, sol_address, evm_address, paused").eq("owner", address)),
  ]);
  if (!wallet) return null;
  const [posts, hiddenPosts, replies, likes, followers, following, communities, chats, tokens, poolBets, poolStaked, swaps, swapVolume,
    tipsSent, tipsReceived, warrenSent, warrenReceived, referred, reportsAgainst, reportsMade, bookmarks] = await Promise.all([
    count(c("posts").eq("author", address).is("repost_of", null)),
    count(c("posts").eq("author", address).eq("hidden", true)),
    count(c("post_replies").eq("author", address)),
    count(c("post_likes").eq("wallet", address)),
    count(c("follows").eq("following", address)),
    count(c("follows").eq("follower", address)),
    count(c("community_members").eq("wallet", address)),
    count(c("chat_members").eq("wallet", address)),
    count(c("launchpad_tokens").eq("creator_wallet", address)),
    count(c("mutuel_bets").eq("wallet_address", address)),
    sum(db.from("mutuel_bets").select("amount").eq("wallet_address", address).limit(5000), "amount"),
    count(c("swaps").eq("wallet", address)),
    sum(db.from("swaps").select("volume_usd").eq("wallet", address).limit(10000), "volume_usd"),
    sum(db.from("post_tips").select("amount").eq("sender", address).limit(5000), "amount"),
    sum(db.from("post_tips").select("amount").eq("recipient", address).limit(5000), "amount"),
    sum(db.from("warren_tips").select("amount").eq("sender", address).limit(5000), "amount"),
    sum(db.from("warren_tips").select("amount").eq("recipient", address).limit(5000), "amount"),
    count(c("referrals").eq("referrer_wallet", address)),
    count(db.from("post_reports").select("id, posts!inner(author)", { count: "exact", head: true }).eq("posts.author", address)),
    count(c("post_reports").eq("reporter", address)),
    count(c("post_bookmarks").eq("wallet", address)),
  ]);
  return {
    wallet, omero: octo?.total_octo ?? 0, banned, xLink, ambassador: amb, referrer: referrer?.referrer_wallet ?? null, aiWallets: aiWallets ?? [],
    counts: { posts, hiddenPosts, replies, likes, followers, following, communities, chats, tokens, poolBets, poolStaked, swaps, swapVolume,
      tipsSent, tipsReceived, warrenSent, warrenReceived, referred, reportsAgainst, reportsMade, bookmarks },
  };
}
