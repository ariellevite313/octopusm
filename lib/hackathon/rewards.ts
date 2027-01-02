/** Récompenses du hackathon : fixées une seule fois, le jour où le projet est diplômé et sain. Payées par un admin. */
import { RULES } from "./rules";
import { evaluateHealth, projectReward, splitVoterShare } from "./scoring";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type Reward = { projectId: string; amountUsd: number; volumeUsd: number; teamWallet: string; teamUsd: number; voters: Record<string, number>; earnedAt: string; paidAt: string | null };
type Row = { project_id: string; amount_usd: number | string; volume_usd: number | string; team_wallet: string; team_usd: number | string; voters: Record<string, number> | null; earned_at: string; paid_at: string | null };

/** Récompenses déjà fixées, par projet. Vide tant que la migration 20270164 n'est pas passée. */
export async function loadRewards(db: Db): Promise<Map<string, Reward>> {
  const { data, error } = await db.from("hackathon_rewards").select("project_id, amount_usd, volume_usd, team_wallet, team_usd, voters, earned_at, paid_at");
  if (error) return new Map();
  return new Map(((data ?? []) as Row[]).map((r) => [r.project_id, {
    projectId: r.project_id, amountUsd: Number(r.amount_usd), volumeUsd: Number(r.volume_usd), teamWallet: r.team_wallet, teamUsd: Number(r.team_usd),
    voters: r.voters ?? {}, earnedAt: r.earned_at, paidAt: r.paid_at,
  }]));
}

/** Partage d'une récompense : les voteurs au prorata de leurs votes, l'équipe garde tout le reste (arrondis compris). */
export function splitReward(amount: number, votesByWallet: Map<string, number>): { teamUsd: number; voters: Record<string, number> } {
  const voters = Object.fromEntries([...splitVoterShare(amount, votesByWallet)].filter(([, v]) => v > 0));
  const given = Object.values(voters).reduce((n, v) => n + v, 0);
  return { teamUsd: Math.round((amount - given) * 100) / 100, voters };
}

type Stats = { holders: number; top10_pct: number; biggest_pct: number; bundle_pct: number; volume_usd: number; platform_rate: number; had_volume_7d: boolean; price_ratio: number | null; frozen_intact: boolean };

/** Fixe la récompense si le projet la mérite. Sans effet si elle existe déjà. */
export async function lockReward(db: Db, project: { id: string; applicant: string }, graduated: boolean, votesByWallet: Map<string, number>): Promise<boolean> {
  if (!graduated) return false;
  const { data: s } = await db.from("hackathon_stats").select("holders, top10_pct, biggest_pct, bundle_pct, volume_usd, platform_rate, had_volume_7d, price_ratio, frozen_intact").eq("project_id", project.id).maybeSingle() as { data: Stats | null };
  if (!s) return false;
  const health = evaluateHealth({
    holders: Number(s.holders), top10Pct: Number(s.top10_pct), biggestPct: Number(s.biggest_pct), bundlePct: Number(s.bundle_pct),
    priceRatio: s.price_ratio === null ? null : Number(s.price_ratio), hadVolume7d: s.had_volume_7d, frozenIntact: s.frozen_intact,
  });
  const amount = projectReward(Number(s.volume_usd), Number(s.platform_rate));
  if (!health.healthy || amount < RULES.minRewardUsd) return false;
  const { teamUsd, voters } = splitReward(amount, votesByWallet);
  const { data, error } = await db.from("hackathon_rewards")
    .upsert({ project_id: project.id, amount_usd: amount, volume_usd: Number(s.volume_usd), team_wallet: project.applicant, team_usd: teamUsd, voters }, { onConflict: "project_id", ignoreDuplicates: true })
    .select("project_id");
  if (error) { console.error("[hackathon-rewards]", error.message); return false; }
  return (data ?? []).length > 0;
}
