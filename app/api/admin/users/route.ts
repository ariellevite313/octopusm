/**
 * GET /api/admin/users?q=&filter=&sort=&page= : tous les comptes connectés, cherchés dans toute la base (pas seulement les premiers).
 * q : adresse (entière ou un morceau), @identifiant, nom affiché, compte X ou GitHub.
 */
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { createAdminClient } from "@/lib/supabase/server";
import { searchTerm, USER_FILTERS, USER_SORTS, USERS_PER_PAGE, type AdminUser } from "@/lib/admin-user-search";

export const dynamic = "force-dynamic";
const COLS = "address, username, display_name, twitter_handle, github_handle, avatar_src, role, status, ai_owner, first_connected_at, last_connected_at, latest_activity_at, latest_activity_label, connection_count, payment_count";

export async function GET(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const sp = new URL(req.url).searchParams;
  const q = searchTerm(sp.get("q")), filter = USER_FILTERS.find((f) => f === sp.get("filter")) ?? "all";
  const sort = USER_SORTS.find((s) => s === sp.get("sort")) ?? "seen", page = Math.max(0, Math.min(100_000, Math.floor(Number(sp.get("page")) || 0)));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  try {
    let query = db.from("wallets").select(COLS, { count: "exact" });
    if (q) {
      // Compte X relié par connexion : rangé dans une autre table
      const { data: x } = await db.from("x_links").select("wallet_address").ilike("x_username", `%${q}%`).limit(50);
      const like = `"%${q}%"`, viaX = ((x ?? []) as { wallet_address: string }[]).map((r) => r.wallet_address).filter((a) => /^[0-9A-Za-z]{32,44}$/.test(a));
      query = query.or([...["address", "username", "display_name", "twitter_handle", "github_handle"].map((c) => `${c}.ilike.${like}`), ...(viaX.length ? [`address.in.(${viaX.join(",")})`] : [])].join(","));
    }
    if (filter === "active") query = query.gte("last_connected_at", ago(1));
    if (filter === "new") query = query.gte("first_connected_at", ago(7));
    if (filter === "named") query = query.not("username", "is", null);
    if (filter === "admins") query = query.eq("role", "admin");
    if (filter === "ai") query = query.not("ai_owner", "is", null);
    else if (!q) query = query.is("ai_owner", null); // les wallets des IA ne sont pas des personnes
    if (filter === "banned") {
      const { data: b, error } = await db.from("banned_wallets").select("wallet").limit(300);
      if (error) throw new Error(error.message);
      const list = ((b ?? []) as { wallet: string }[]).map((r) => r.wallet).filter((a) => /^[0-9A-Za-z]{32,44}$/.test(a));
      if (!list.length) return NextResponse.json({ users: [], total: 0 });
      const sol = list.filter((a) => !a.startsWith("0x")), evm = list.filter((a) => a.startsWith("0x"));
      query = query.or([...(sol.length ? [`address.in.(${sol.join(",")})`] : []), ...evm.map((a) => `address.ilike.${a}`)].join(","));
    }
    const by = { seen: "last_connected_at", newest: "first_connected_at", connections: "connection_count" }[sort];
    const { data, count, error } = await query.order(by, { ascending: false, nullsFirst: false }).order("address").range(page * USERS_PER_PAGE, (page + 1) * USERS_PER_PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Omit<AdminUser, "omero" | "level" | "banned">[];
    const ids = [...new Set(rows.flatMap((r) => (r.address.startsWith("0x") ? [r.address, r.address.toLowerCase()] : [r.address])))];
    const none = { data: [] };
    const [octo, lv, ban] = ids.length ? await Promise.all([
      db.from("leaderboard_octo").select("wallet_address, total_octo").in("wallet_address", ids),
      db.from("level_cache").select("wallet, level").in("wallet", ids),
      db.from("banned_wallets").select("wallet").in("wallet", ids),
    ]) : [none, none, none];
    const key = (a: string) => (a.startsWith("0x") ? a.toLowerCase() : a);
    const omero = new Map<string, number>(), level = new Map<string, number>(), banned = new Set<string>();
    for (const r of (octo.data ?? []) as { wallet_address: string; total_octo: number }[]) omero.set(key(r.wallet_address), Number(r.total_octo) || 0);
    for (const r of (lv.data ?? []) as { wallet: string; level: number }[]) level.set(key(r.wallet), r.level);
    for (const r of (ban.data ?? []) as { wallet: string }[]) banned.add(key(r.wallet));
    const users: AdminUser[] = rows.map((r) => ({ ...r, omero: omero.get(key(r.address)) ?? 0, level: level.get(key(r.address)) ?? -1, banned: banned.has(key(r.address)) }));
    return NextResponse.json({ users, total: count ?? users.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[admin/users]", (e as Error).message);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
