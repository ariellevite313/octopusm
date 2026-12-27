/**
 * Frais réels des lancements en SOL, lus sur la config Meteora du serveur (données publiques) : ce que paie le trader et ce que
 * gagne le créateur, après les 20 % de Meteora. Le formulaire affiche ainsi toujours les vrais frais. Gardé 1 h en mémoire.
 */
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { SOL_FEE_TIERS, type SolFeeTier } from "@/lib/launch/fee-tiers";

export type Fees = Record<SolFeeTier, { total: string; creator: string }>;
const METEORA_SHARE = 0.2;
const pct = (n: number) => `${+n.toFixed(2)}%`;

/** Frais (en numérateur sur 1 milliard) et part du créateur (en %) vers le texte affiché. */
export function feeLabels(numerator: number, creatorPct: number): { total: string; creator: string } | null {
  if (!(numerator > 0 && numerator <= 100_000_000) || !(creatorPct >= 0 && creatorPct <= 100)) return null;
  const total = numerator / 1e7;
  // Arrondi vers le bas à un chiffre : on n'annonce jamais plus que le vrai gain
  return { total: pct(total), creator: pct(Math.floor(total * (1 - METEORA_SHARE) * (creatorPct / 100) * 10 + 1e-9) / 10) };
}

let memo: { at: number; v: Fees } | null = null;

export async function launchFees(): Promise<Fees> {
  if (memo && Date.now() - memo.at < 3_600_000) return memo.v;
  const v: Fees = { ...SOL_FEE_TIERS };
  let ok = true;
  try {
    const { DynamicBondingCurveClient } = await import("@meteora-ag/dynamic-bonding-curve-sdk");
    const client = new DynamicBondingCurveClient(solanaConnection(), "confirmed");
    await Promise.all(([["standard", process.env.DBC_CONFIG_KEY], ["low", process.env.DBC_CONFIG_KEY_LOW]] as const).map(async ([k, key]) => {
      if (!key) return;
      const c = await client.state.getPoolConfig(new PublicKey(key));
      const f = c && feeLabels(Number(c.poolFees.baseFee.cliffFeeNumerator.toString()), c.creatorTradingFeePercentage);
      if (f) v[k] = f; else ok = false;
    }));
  } catch (e) { ok = false; console.error("[config-fees]", (e as Error).message); }
  // Lecture ratée : chiffres habituels, et on réessaie dans une minute
  memo = { at: ok ? Date.now() : Date.now() - 3_540_000, v };
  return v;
}
