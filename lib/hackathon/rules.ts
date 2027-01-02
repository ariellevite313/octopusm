/** Règles chiffrées du hackathon. Un seul endroit : toute valeur du règlement se change ici. */
export const RULES = {
  weights: { holders: 0.1, volume: 0.6, votes: 0.3 },
  /** Plafond de votes par wallet (groupe de wallets liés compté comme un seul). */
  voteCapPerWallet: 1000,
  /** Un wallet compte comme holder réel au-dessus de cette part du supply, en %. */
  minHolderPct: 0.001,
  /** Vote minimum par projet, en dollars. */
  minVoteUsd: 1,
  /** Part de la récompense d'un projet reversée à ses voteurs. */
  voterShare: 0.2,
  /** Part des frais gagnés par la plateforme sur un token, rendue au projet quand il est diplômé. */
  rewardShareOfPlatformFees: 0.5,
  /** En dessous, la récompense n'est pas encore fixée (en dollars). */
  minRewardUsd: 1,
  /** Santé du token au moment où la récompense est fixée. */
  health: { minHolders: 100, maxTop10Pct: 40, maxBiggestPct: 5, maxBundlePct: 10, minPriceRatio: 0.3 },
  team: { maxSupplyPct: 10, minFreezeDays: 365 },
} as const;

/** Part de la plateforme par chaîne (voir lib/trade-rewards.ts). */
export const PLATFORM_RATE = { arc: 0.0025, solanaStandard: 0.0068, solanaLow: 0.005 } as const;
