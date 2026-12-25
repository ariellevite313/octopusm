/** Recherche d'utilisateurs dans l'admin : valeurs partagées entre l'écran et l'API. */
export const USERS_PER_PAGE = 30;
export const USER_FILTERS = ["all", "active", "new", "named", "admins", "banned", "ai"] as const;
export const USER_SORTS = ["seen", "newest", "connections"] as const;
export type UserFilter = (typeof USER_FILTERS)[number];
export type UserSort = (typeof USER_SORTS)[number];
export type AdminUser = {
  address: string; username: string | null; display_name: string | null; twitter_handle: string | null; github_handle: string | null; avatar_src: string | null;
  role: string; status: string | null; ai_owner: string | null; first_connected_at: string | null; last_connected_at: string | null; latest_activity_at: string | null;
  latest_activity_label: string | null; connection_count: number | null; payment_count: number | null; omero: number; level: number; banned: boolean;
};

/** Texte cherché : accepte un lien de profil, un @identifiant ou une adresse ; retire tout ce qui a un sens dans la requête. */
export function searchTerm(raw: string | null | undefined): string {
  let s = (raw ?? "").trim();
  const link = s.match(/^https?:\/\/[^/]+\/(?:profile\/|@)([^/?#]+)/i);
  if (link) s = link[1];
  return s.replace(/^@/, "").replace(/[^\p{L}\p{N}_. -]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80);
}
