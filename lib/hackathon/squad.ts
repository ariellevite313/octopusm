/**
 * Squad du hackathon : un projet, son équipe (le candidat + les autres wallets de l'équipe) et ceux qui votent pour lui
 * (1 $ investi = 1 vote). Voter, c'est rejoindre la squad : on reçoit une part du prix si le projet gagne.
 */
import { HACKATHON } from "./config";
import { RULES } from "./rules";
import { loadTrades, summarize } from "./ledger";
import { loadBoard, type BoardRow } from "./leaderboard";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);

export type SquadMember = { wallet: string; name: string; avatar: string; role: "owner" | "team" | "voter"; votes: number; gainUsd: number; followers: number };
export type Squad = {
  id: string; name: string; description: string; siteUrl: string | null; githubUrl: string | null; xHandle: string | null; category: string;
  row: BoardRow; members: SquadMember[]; voterPoolUsd: number;
};

const cache = new Map<string, { at: number; s: Squad }>();

export async function loadSquad(db: Db, id: string): Promise<Squad | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 60_000) return hit.s;
  const { data: p } = await db.from("hackathon_projects").select("id, token_id, applicant, name, description, site_url, github_url, x_handle, category, team_wallets, status").eq("id", id).maybeSingle();
  if (!p || p.status !== "approved") return null;
  const board = await loadBoard(db);
  const row = board.rows.find((r) => r.projectId === id);
  if (!row) return null;
  const { data: tok } = await db.from("launchpad_tokens").select("id, chain, arc_launch_id").eq("id", p.token_id).maybeSingle();
  const team = [norm(p.applicant), ...((p.team_wallets ?? []) as string[]).map(norm)];
  const teamSet = new Set(team);
  const win = { startMs: Date.parse(HACKATHON.startsAt), endMs: Date.parse(HACKATHON.endsAt) };
  const sum = tok ? summarize(await loadTrades(db, tok), teamSet, win) : { votes: 0, votesByWallet: new Map<string, number>() };
  const voterPoolUsd = (row.prizeUsd ?? 0) * RULES.voterShare;
  const voters = [...sum.votesByWallet.entries()].sort((a, b) => b[1] - a[1]).slice(0, 300);
  const all = [...new Set([...team, ...voters.map(([w]) => w)])];
  const profiles = await getProfiles(db, all).catch(() => new Map());
  // Abonnés de chaque membre
  const followers = new Map<string, number>();
  try {
    const { data: fl } = await db.from("follows").select("following").in("following", all).limit(20_000);
    for (const r of (fl ?? []) as { following: string }[]) followers.set(r.following, (followers.get(r.following) ?? 0) + 1);
  } catch { /* sans abonnés */ }
  const mk = (wallet: string, role: SquadMember["role"], votes: number): SquadMember => {
    const pr = profiles.get(wallet);
    return {
      wallet, role, votes,
      gainUsd: role === "voter" && sum.votes > 0 ? Math.floor((voterPoolUsd * votes / sum.votes) * 100) / 100 : 0,
      name: pr?.name ?? `${wallet.slice(0, 4)}…${wallet.slice(-4)}`, avatar: avatarOr(pr?.avatar_src ?? null), followers: followers.get(wallet) ?? 0,
    };
  };
  const s: Squad = {
    id, name: p.name, description: p.description, siteUrl: p.site_url ?? null, githubUrl: p.github_url ?? null, xHandle: p.x_handle ?? null, category: p.category,
    row, voterPoolUsd,
    members: [mk(team[0], "owner", 0), ...team.slice(1).map((w) => mk(w, "team", 0)), ...voters.map(([w, v]) => mk(w, "voter", v))],
  };
  cache.set(id, { at: Date.now(), s });
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  return s;
}

/** Vrai si le wallet est dans la squad (équipe ou au moins 1 vote). */
export async function isSquadMember(db: Db, id: string, wallet: string): Promise<boolean> {
  const s = await loadSquad(db, id);
  return !!s?.members.some((m) => m.wallet === norm(wallet));
}

/** Oublie la squad gardée en mémoire (après un vote, pour voir le nouveau membre tout de suite). */
export const dropSquadCache = (id: string) => { cache.delete(id); };
