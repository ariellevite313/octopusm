/** Squads d'un wallet : les projets dont il fait partie de l'équipe et ceux pour lesquels il a voté (voter = rejoindre). */
import { loadBoard } from "./leaderboard";
import { loadMyVotes } from "./my-votes";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);
export type MySquad = { id: string; name: string; logo: string | null };

const cache = new Map<string, { at: number; list: MySquad[] }>();

export async function loadMySquads(db: Db, wallet: string): Promise<MySquad[]> {
  const w = norm(wallet);
  const hit = cache.get(w);
  if (hit && Date.now() - hit.at < 3 * 60_000) return hit.list;
  const [board, { data: projects }, votes] = await Promise.all([
    loadBoard(db),
    db.from("hackathon_projects").select("id, applicant, team_wallets").eq("status", "approved"),
    loadMyVotes(db, w).catch(() => ({ items: [] as { projectId: string }[] })),
  ]);
  const team = ((projects ?? []) as { id: string; applicant: string; team_wallets: string[] | null }[])
    .filter((p) => [p.applicant, ...(p.team_wallets ?? [])].map(norm).includes(w)).map((p) => p.id);
  const ids = [...new Set([...team, ...votes.items.map((v) => v.projectId)])];
  const rows = new Map(board.rows.map((r) => [r.projectId, r]));
  const list = ids.map((id) => rows.get(id)).filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ id: r.projectId, name: r.name, logo: r.logoUrl ?? null }));
  cache.set(w, { at: Date.now(), list });
  if (cache.size > 2000) cache.delete(cache.keys().next().value as string);
  return list;
}
