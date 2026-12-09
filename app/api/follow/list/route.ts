/** GET /api/follow/list?wallet=&kind=followers|following|mutual : liste des abonnés, abonnements ou abonnés réciproques. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { normWallet } from "@/lib/social/posts";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const raw = sp.get("wallet") ?? "";
  if (!raw) return NextResponse.json({ users: [] });
  const w = normWallet(raw);
  const kind = sp.get("kind") === "following" ? "following" : sp.get("kind") === "mutual" ? "mutual" : "followers";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [fr, fg] = await Promise.all([
    kind !== "following" ? db.from("follows").select("follower, created_at").eq("following", w).order("created_at", { ascending: false }).limit(500) : Promise.resolve({ data: [] }),
    kind !== "followers" ? db.from("follows").select("following, created_at").eq("follower", w).order("created_at", { ascending: false }).limit(500) : Promise.resolve({ data: [] }),
  ]);
  const followers = ((fr.data ?? []) as { follower: string }[]).map((x) => x.follower);
  const following = ((fg.data ?? []) as { following: string }[]).map((x) => x.following);
  const list = kind === "followers" ? followers : kind === "following" ? following : followers.filter((x) => new Set(following).has(x));
  if (!list.length) return NextResponse.json({ users: [] });
  const me = await getWalletAddress().catch(() => null);
  const [profiles, mine] = await Promise.all([
    getProfiles(db, list).catch(() => new Map()),
    me ? db.from("follows").select("following").eq("follower", normWallet(me)).in("following", list).then((r: { data: { following: string }[] | null }) => new Set((r.data ?? []).map((x) => x.following)), () => new Set<string>()) : Promise.resolve(new Set<string>()),
  ]);
  return NextResponse.json({
    users: list.map((x) => {
      const p = profiles.get(x);
      return { wallet: x, name: p?.name ?? `${x.slice(0, 4)}…${x.slice(-4)}`, username: p?.username ?? null, avatar: avatarOr(p?.avatar_src ?? null), i_follow: mine.has(x), me: !!me && normWallet(me) === x };
    }),
  });
}
