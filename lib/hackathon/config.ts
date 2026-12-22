/** Réglages publics du hackathon. Un seul endroit pour les dates, le montant et les liens. */
export const HACKATHON = {
  name: "OM Builders Hackathon",
  /** Dates officielles affichées */
  startsAt: "2026-12-25T00:00:00Z",
  endsAt: "2027-01-26T23:59:59Z",
  payoutAt: "2027-01-27T00:00:00Z",
  /** Les achats et le volume comptent depuis cette date : les votes déjà faits sont gardés */
  countsFrom: "2026-11-24T00:00:00Z",
  /** Les inscriptions ferment dès que ce nombre de projets est inscrit (aussi vérifié en base, migration 20270151) */
  maxProjects: 50,
  maxPrizeUsdc: 100_000,
  discord: "https://discord.gg/q8wzZEtn",
  telegram: "https://t.me/Omdotfun",
} as const;

export type HackathonPhase = "soon" | "live" | "ended";

export function hackathonPhase(now: number = Date.now()): HackathonPhase {
  if (now < Date.parse(HACKATHON.countsFrom)) return "soon";
  if (now <= Date.parse(HACKATHON.endsAt)) return "live";
  return "ended";
}

/** Fenêtre pendant laquelle les achats, les votes et le volume comptent. */
export const HACKATHON_WINDOW = { startMs: Date.parse(HACKATHON.countsFrom), endMs: Date.parse(HACKATHON.endsAt) } as const;

/** Inscriptions ouvertes tant qu'il reste une place (50 projets) et que le concours n'est pas fini. */
export function applicationsOpen(registered: number, now: number = Date.now()): boolean {
  return registered < HACKATHON.maxProjects && now <= Date.parse(HACKATHON.endsAt);
}

/** Taille maximale d'une équipe (client et serveur). */
export const MAX_TEAM = 4;
