/** Lien public d'un profil : /@identifiant quand il existe, sinon /profile/adresse (pas d'identifiant choisi). */
export const profilePath = (wallet: string, username?: string | null) =>
  username && /^[A-Za-z0-9_]{3,30}$/.test(username) ? `/@${username}` : `/profile/${encodeURIComponent(wallet)}`;
