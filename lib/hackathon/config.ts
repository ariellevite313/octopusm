/** Réglages publics du hackathon : ouvert toute l'année, sans limite de projets. */
export const HACKATHON = {
  name: "OM Builders Hackathon",
  startsAt: "2026-12-25T00:00:00Z",
  /** Passage à la version sans date de fin */
  openSince: "2027-01-02T00:00:00Z",
  /** Les achats et le volume comptent depuis cette date : les votes déjà faits sont gardés */
  countsFrom: "2026-11-24T00:00:00Z",
  discord: "https://discord.gg/q8wzZEtn",
  telegram: "https://t.me/Omdotfun",
} as const;

export type HackathonPhase = "soon" | "live";

export function hackathonPhase(now: number = Date.now()): HackathonPhase {
  return now < Date.parse(HACKATHON.countsFrom) ? "soon" : "live";
}

/** Fenêtre pendant laquelle les achats, les votes et le volume comptent : pas de fin. */
export const HACKATHON_WINDOW = { startMs: Date.parse(HACKATHON.countsFrom), endMs: Number.POSITIVE_INFINITY } as const;

/** Taille maximale d'une équipe (client et serveur). */
export const MAX_TEAM = 4;
