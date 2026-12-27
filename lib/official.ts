/** Comptes officiels d'OMdot.fun. Adresses publiques (voir aussi supabase/migrations/20270154_official_channel.sql). */
export const OFFICIAL_CHANNEL_OWNER = "8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks";

/** Chaîne OMERS (actualités d'OM) : montrée à tous et tous les comptes y sont abonnés (supabase/migrations/20270159_omers_channel.sql). */
export const OMERS_CHANNEL = "375c2ad0-d1c5-44a8-aba3-661afe114645";

/** Leurs stories passent en premier et sont montrées à tout le monde. */
export const OFFICIAL_STORY_WALLETS: ReadonlySet<string> = new Set([
  "EsR6usyjCzhgL6dZFqHRsw6pDh7CgvfHtkQzCybJMuCZ",
  OFFICIAL_CHANNEL_OWNER,
]);
