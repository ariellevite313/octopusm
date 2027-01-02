/** Programme ambassadeur : constantes partagées (page publique, API, admin). */
/** 10 ambassadeurs déjà choisis + 5 nouveaux pour la session de janvier 2027. */
export const AMBASSADOR_NEW = 5;
export const AMBASSADOR_MAX = 15;
/** Ouverture des candidatures : le 2 janvier 2027 à 0 h (UTC). */
export const AMBASSADOR_OPENS_AT = "2027-01-02T00:00:00Z";

/**
 * État de la session. Une date limite d'avant l'ouverture appartient à la session précédente et ne compte plus :
 * les candidatures restent alors ouvertes jusqu'à ce que les places soient prises, ou jusqu'à la date choisie dans l'admin.
 */
export function ambassadorSession(applyUntil: string | null | undefined, now: number, opensAt?: string | null): { state: "soon" | "open" | "closed"; until: number | null } {
  const opens = opensAt && !Number.isNaN(Date.parse(opensAt)) ? Date.parse(opensAt) : Date.parse(AMBASSADOR_OPENS_AT);
  if (now < opens) return { state: "soon", until: null };
  const u = applyUntil ? Date.parse(applyUntil) : NaN;
  if (Number.isNaN(u) || u <= opens) return { state: "open", until: null };
  return { state: now <= u ? "open" : "closed", until: u };
}

/** Réglages de l'appel en cours : ceux lancés depuis l'admin, sinon ceux de janvier 2027. */
export type CallSettings = { apply_until: string | null; results_at: string | null; opens_at: string | null; max: number; places: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function callSettings(db: any): Promise<CallSettings> {
  const def = { apply_until: null, results_at: null, opens_at: null, max: AMBASSADOR_MAX, places: AMBASSADOR_NEW };
  let { data, error } = await db.from("ambassador_settings").select("apply_until, results_at, opens_at, max_places, new_places").eq("id", 1).maybeSingle();
  // Avant la migration 20270163 : sans les colonnes des appels
  if (error) ({ data, error } = await db.from("ambassador_settings").select("apply_until, results_at").eq("id", 1).maybeSingle());
  if (error || !data) return def;
  return { apply_until: data.apply_until ?? null, results_at: data.results_at ?? null, opens_at: data.opens_at ?? null, max: data.max_places ?? AMBASSADOR_MAX, places: data.new_places ?? AMBASSADOR_NEW };
}
export const AMBASSADOR_MIN_FOLLOWERS = 1000;
export const AMBASSADOR_WELCOME_OMERO = 200;
export const AMBASSADOR_SHARE_PCT = 30;
export const NORMAL_REFERRAL_PCT = 10;

/**
 * Grades des ambassadeurs (comme les paliers de Fomo) : la part des frais monte avec le volume
 * total acheté par leurs filleuls sur OM. On commence à 30 %, jusqu'à 50 %.
 */
export const AMBASSADOR_MAX_PCT = 50;
export type AmbassadorGrade = { key: "bronze" | "silver" | "gold" | "platinum" | "diamond"; name: string; pct: number; minVolume: number };
export const AMBASSADOR_GRADES: AmbassadorGrade[] = [
  { key: "bronze", name: "Bronze", pct: 30, minVolume: 0 },
  { key: "silver", name: "Silver", pct: 35, minVolume: 50_000 },
  { key: "gold", name: "Gold", pct: 40, minVolume: 250_000 },
  { key: "platinum", name: "Platinum", pct: 45, minVolume: 1_000_000 },
  { key: "diamond", name: "Diamond", pct: 50, minVolume: 5_000_000 },
];
/** Grade atteint pour ce volume de filleuls (en $), et le suivant (null au sommet). */
export function gradeFor(volumeUsd: number): { grade: AmbassadorGrade; next: AmbassadorGrade | null } {
  const v = Number.isFinite(volumeUsd) ? Math.max(0, volumeUsd) : 0;
  let i = 0;
  for (let k = 0; k < AMBASSADOR_GRADES.length; k++) if (v >= AMBASSADOR_GRADES[k].minVolume) i = k;
  return { grade: AMBASSADOR_GRADES[i], next: AMBASSADOR_GRADES[i + 1] ?? null };
}

/**
 * Gains cumulés (en $) d'un ambassadeur quand il atteint ce grade, estimés : on suppose que la plateforme encaisse 0,5 % du volume
 * (le taux Solana prudent) et on applique la part de chaque grade sur sa tranche de volume. C'est un ordre de grandeur, pas une promesse.
 */
export function earningsToReach(grade: AmbassadorGrade): number {
  let total = 0;
  for (let i = 0; i < AMBASSADOR_GRADES.length; i++) {
    const g = AMBASSADOR_GRADES[i];
    if (g.key === grade.key) break;
    const next = AMBASSADOR_GRADES[i + 1];
    total += (next.minVolume - g.minVolume) * 0.005 * (g.pct / 100);
  }
  return Math.round(total);
}
