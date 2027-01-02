/** Score, classement et récompense du hackathon. Fonctions pures : aucune lecture de base ici. */
import { RULES } from "./rules";

export type ProjectMetrics = {
  id: string;
  holders: number;      // holders réels (hors pool, hors équipe)
  volumeUsd: number;    // volume net dans la fenêtre, hors wallets de l'équipe
  votes: number;        // votes après plafond par wallet
  graduated: boolean;
  healthy: boolean;     // seuils de santé respectés
  excluded: boolean;
};
export type Ranked = ProjectMetrics & { score: number; rank: number; eligible: boolean };

const ratio = (v: number, max: number) => (max > 0 ? v / max : 0);

/** Chaque mesure est divisée par la meilleure valeur du classement : le score va de 0 à 100. */
export function rankProjects(list: ProjectMetrics[]): Ranked[] {
  const live = list.filter((p) => !p.excluded);
  const maxH = Math.max(0, ...live.map((p) => p.holders));
  const maxV = Math.max(0, ...live.map((p) => p.volumeUsd));
  const maxO = Math.max(0, ...live.map((p) => p.votes));
  const w = RULES.weights;
  const scored = live.map((p) => ({
    ...p,
    score: Math.round((w.holders * ratio(p.holders, maxH) + w.volume * ratio(p.volumeUsd, maxV) + w.votes * ratio(p.votes, maxO)) * 10_000) / 100,
    eligible: p.graduated && p.healthy,
    rank: 0,
  }));
  scored.sort((a, b) => b.score - a.score || b.volumeUsd - a.volumeUsd || a.id.localeCompare(b.id));
  scored.forEach((p, i) => { p.rank = i + 1; });
  return scored;
}

/** Récompense d'un projet : la moitié des frais que son token a rapportés à la plateforme, arrondie au centime inférieur. */
export function projectReward(volumeUsd: number, platformRate: number): number {
  return Math.floor(Math.max(0, volumeUsd) * platformRate * RULES.rewardShareOfPlatformFees * 100 + 1e-6) / 100;
}

/** Partage de la part des voteurs entre eux, au prorata de leurs votes (après plafond). */
export function splitVoterShare(prize: number, votesByWallet: Map<string, number>): Map<string, number> {
  const pot = prize * RULES.voterShare;
  const total = [...votesByWallet.values()].reduce((s, v) => s + v, 0);
  const out = new Map<string, number>();
  if (!(total > 0)) return out;
  for (const [w, v] of votesByWallet) out.set(w, Math.floor((pot * v / total) * 100) / 100);
  return out;
}

export type HealthInput = {
  holders: number; top10Pct: number; biggestPct: number; bundlePct: number;
  priceRatio: number | null;   // prix / prix de graduation ; null = non mesuré
  hadVolume7d: boolean; frozenIntact: boolean;
};
export function evaluateHealth(m: HealthInput): { healthy: boolean; reasons: string[] } {
  const h = RULES.health;
  const reasons: string[] = [];
  if (m.holders < h.minHolders) reasons.push("holders");
  if (m.top10Pct > h.maxTop10Pct) reasons.push("concentration");
  if (m.biggestPct > h.maxBiggestPct) reasons.push("biggest_holder");
  if (m.bundlePct > h.maxBundlePct) reasons.push("bundle");
  if (m.priceRatio !== null && m.priceRatio < h.minPriceRatio) reasons.push("price");
  if (!m.hadVolume7d) reasons.push("volume");
  if (!m.frozenIntact) reasons.push("frozen_tokens");
  return { healthy: reasons.length === 0, reasons };
}
