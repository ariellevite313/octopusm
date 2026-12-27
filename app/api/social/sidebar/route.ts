/**
 * GET /api/social/sidebar → colonne de droite du fil (ordinateur) :
 *   trending : hashtags et tokens les plus cités sur 7 jours
 *   who      : comptes à suivre : seulement les comptes avec une puce OM et actifs ces 14 derniers jours,
 *              les plus suivis d'abord (hors soi-même et comptes déjà suivis)
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { normWallet } from "@/lib/social/posts";
import { getOctoTier, isOfficialWallet } from "@/components/leaderboard/octo-tier-badge";

export const dynamic = "force-dynamic";

/** Un compte est actif s'il a fait quelque chose sur OM pendant ces jours */
const ACTIVE_DAYS = 14;

type Trend = { kind: "tag" | "token"; label: string; count: number; href: string; logo: string | null; name: string | null };
type Who = { wallet: string; username: string | null; name: string | null; avatar: string | null; followers: number; octo: number };

export async function GET() {
  const raw = await getWalletAddress();
  const viewer = raw ? normWallet(raw) : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();

  // Tendances
  const trending: Trend[] = [];
  try {
    const { data: ps } = await admin.from("posts").select("author, tags, token_id").eq("hidden", false).gte("created_at", since).order("created_at", { ascending: false }).limit(1000);
    const tags = new Map<string, number>(), toks = new Map<string, number>();
    for (const p of (ps ?? []) as { tags: string[] | null; token_id: string | null }[]) {
      for (const t of p.tags ?? []) tags.set(t, (tags.get(t) ?? 0) + 1);
      if (p.token_id) toks.set(p.token_id, (toks.get(p.token_id) ?? 0) + 1);
    }
    const topToks = [...toks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (topToks.length) {
      const { data: ts } = await admin.from("launchpad_tokens").select("id, name, ticker, logo_url, mint_address, is_hidden").in("id", topToks.map(([id]) => id));
      const byId = new Map(((ts ?? []) as { id: string; name: string; ticker: string; logo_url: string | null; mint_address: string | null; is_hidden: boolean | null }[]).map((t) => [t.id, t]));
      for (const [id, n] of topToks) {
        const t = byId.get(id);
        if (t && !t.is_hidden) trending.push({ kind: "token", label: `$${t.ticker}`, count: n, href: `/launchpad/${t.mint_address ?? t.id}`, logo: t.logo_url, name: t.name });
      }
    }
    for (const [t, n] of [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
      trending.push({ kind: "tag", label: `#${t}`, count: n, href: `/?tag=${encodeURIComponent(t)}`, logo: null, name: null });
    }
    trending.sort((a, b) => b.count - a.count);
    trending.splice(5);
  } catch { /* colonne tags absente */ }

  // Comptes à suivre
  const who: Who[] = [];
  try {
    const active14 = new Date(Date.now() - ACTIVE_DAYS * 86400_000).toISOString();
    const [{ data: fs }, mine, { data: rec }, { data: acts }] = await Promise.all([
      admin.from("follows").select("following").limit(5000),
      viewer ? admin.from("follows").select("following").eq("follower", viewer) : Promise.resolve({ data: [] }),
      admin.from("posts").select("author").eq("hidden", false).gte("created_at", active14).order("created_at", { ascending: false }).limit(1000),
      admin.from("octo_transactions").select("wallet_address").in("type", ["bet", "swap", "launch", "tip_sent", "pack"]).gte("created_at", active14).order("created_at", { ascending: false }).limit(1000),
    ]);
    const skip = new Set<string>([...(((mine.data ?? []) as { following: string }[]).map((x) => x.following)), ...(viewer ? [viewer] : [])]);
    const counts = new Map<string, number>();
    for (const f of (fs ?? []) as { following: string }[]) counts.set(f.following, (counts.get(f.following) ?? 0) + 1);
    // Actif : a publié, échangé, prédit, lancé un token, donné un tip ou ouvert un pack récemment
    const active = new Set<string>([...((rec ?? []) as { author: string }[]).map((r) => r.author), ...((acts ?? []) as { wallet_address: string }[]).map((r) => normWallet(r.wallet_address))]);
    const ids = [...active].filter((w) => w && !skip.has(w)).sort((x, y) => (counts.get(y) ?? 0) - (counts.get(x) ?? 0)).slice(0, 150);
    if (ids.length) {
      const [{ data: ws }, bans, lv] = await Promise.all([
        admin.from("wallets").select("address, username, display_name, avatar_src").in("address", ids),
        admin.from("banned_wallets").select("wallet").in("wallet", ids).then((r: { data: unknown }) => r, () => ({ data: [] })),
        admin.from("leaderboard_octo").select("wallet_address, total_octo, peak_octo").in("wallet_address", ids).then((r: { data: unknown }) => r, () => ({ data: [] })),
      ]);
      // Puce de certification : le plus haut niveau OMERO atteint, comme partout ailleurs
      const octo = new Map(((lv.data ?? []) as { wallet_address: string; total_octo: number | null; peak_octo: number | null }[]).map((o) => [o.wallet_address, Math.max(Number(o.total_octo ?? 0), Number(o.peak_octo ?? 0))]));
      const banned = new Set(((bans.data ?? []) as { wallet: string }[]).map((b) => b.wallet));
      const byW = new Map(((ws ?? []) as { address: string; username: string | null; display_name: string | null; avatar_src: string | null }[]).map((w) => [w.address, w]));
      for (const id of ids) {
        const w = byW.get(id);
        if (!w || banned.has(id)) continue;
        if (!isOfficialWallet(id) && !getOctoTier(octo.get(id) ?? 0)) continue; // sans puce : jamais proposé
        who.push({ wallet: id, username: w.username, name: w.display_name, avatar: w.avatar_src, followers: counts.get(id) ?? 0, octo: octo.get(id) ?? 0 });
        if (who.length === 10) break; // 3 à droite sur grand écran, 10 dans le carrousel du fil
      }
    }
  } catch { /* ignore */ }

  return NextResponse.json({ trending, who });
}
