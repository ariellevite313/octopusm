/**
 * Chiffres des utilisateurs pour le tableau de bord admin : total (humains, sans les wallets des IA), nouveaux,
 * actifs, comptes vérifiés, wallets des IA, et inscriptions par jour sur 30 jours. Lecture seule.
 */
import { createAdminClient } from "@/lib/supabase/server";
import { VERIFIED_MIN } from "@/lib/social/rank";

export type UserStats = {
  total: number; newToday: number; new7d: number; new30d: number; active24h: number; active7d: number;
  verified: number; aiWallets: number; xLinked: number; daily: { day: string; n: number }[];
};

export async function getUserStats(): Promise<UserStats> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const D = 86_400_000;
  const startToday = new Date(); startToday.setUTCHours(0, 0, 0, 0);
  const humans = () => db.from("wallets").select("address", { count: "exact", head: true }).is("ai_owner", null);
  const n = async (q: PromiseLike<{ count: number | null }>) => { try { return (await q).count ?? 0; } catch { return 0; } };
  const [total, newToday, new7d, new30d, active24h, active7d, verified, aiWallets, xLinked, recent] = await Promise.all([
    n(humans()),
    n(humans().gte("first_connected_at", startToday.toISOString())),
    n(humans().gte("first_connected_at", ago(7 * D))),
    n(humans().gte("first_connected_at", ago(30 * D))),
    n(humans().gte("last_connected_at", ago(D))),
    n(humans().gte("last_connected_at", ago(7 * D))),
    n(db.from("leaderboard_octo").select("wallet_address", { count: "exact", head: true }).gte("total_octo", VERIFIED_MIN)),
    n(db.from("wallets").select("address", { count: "exact", head: true }).not("ai_owner", "is", null)),
    n(db.from("x_links").select("x_user_id", { count: "exact", head: true })),
    db.from("wallets").select("first_connected_at").is("ai_owner", null).gte("first_connected_at", ago(30 * D)).limit(50000).then((r: { data: unknown }) => r, () => ({ data: [] })),
  ]);
  // Inscriptions par jour (UTC), les 30 derniers jours, jours vides compris
  const byDay = new Map<string, number>();
  for (let i = 29; i >= 0; i--) byDay.set(new Date(Date.now() - i * D).toISOString().slice(0, 10), 0);
  for (const r of ((recent as { data: { first_connected_at: string | null }[] | null }).data ?? [])) {
    const k = r.first_connected_at?.slice(0, 10);
    if (k && byDay.has(k)) byDay.set(k, (byDay.get(k) ?? 0) + 1);
  }
  return { total, newToday, new7d, new30d, active24h, active7d, verified, aiWallets, xLinked, daily: [...byDay].map(([day, n]) => ({ day, n })) };
}
