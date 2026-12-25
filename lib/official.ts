/** Comptes officiels d'OMdot.fun. Adresses publiques (voir aussi supabase/migrations/20270154_official_channel.sql). */
export const OFFICIAL_CHANNEL_OWNER = "8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks";

/** Leurs stories passent en premier et sont montrées à tout le monde. */
export const OFFICIAL_STORY_WALLETS: ReadonlySet<string> = new Set([
  "EsR6usyjCzhgL6dZFqHRsw6pDh7CgvfHtkQzCybJMuCZ",
  OFFICIAL_CHANNEL_OWNER,
]);
