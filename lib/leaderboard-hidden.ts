/** Wallets retirés des classements par un admin (table leaderboard_hidden). Sans la table : personne n'est retiré. */
import "server-only";
import { createAdminClient } from "@/lib/supabase/server";

let cache: { at: number; v: Set<string> } | null = null;
const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);

export async function hiddenWallets(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < 30_000) return cache.v;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createAdminClient() as any).from("leaderboard_hidden").select("wallet").limit(5000);
    const v = new Set<string>(error ? [] : ((data ?? []) as { wallet: string }[]).map((r) => norm(r.wallet)));
    cache = { at: Date.now(), v };
    return v;
  } catch { return cache?.v ?? new Set(); }
}
export function clearHiddenCache() { cache = null; }

/** Retire les wallets cachés d'une liste et renumérote le rang (champ `rank` s'il existe). */
export async function withoutHidden<T>(rows: T[], walletOf: (r: T) => string): Promise<T[]> {
  const h = await hiddenWallets();
  if (!h.size) return rows;
  const out = rows.filter((r) => !h.has(norm(walletOf(r))));
  out.forEach((r, i) => { if (r && typeof r === "object" && "rank" in (r as object)) (r as unknown as { rank: number }).rank = i + 1; });
  return out;
}
