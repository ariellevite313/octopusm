/** Durées Up/Down en pause (5 min à 1 h) : visibles mais sans paris, « Bientôt disponible ». */
export const PAUSED_DURATIONS = [5, 15, 30, 60];
export const isPausedDuration = (minutes: number) => PAUSED_DURATIONS.includes(minutes);

/** Fermeture des mises, en minutes avant la fin du round : près de la fin, le résultat est presque connu. */
export const betCutoffMin = (minutes: number) => (minutes >= 1440 ? 120 : minutes >= 240 ? 30 : Math.max(1, Math.floor(minutes / 8)));
/** Heure limite des mises d'un round (calculée ici, donc valable aussi pour les rounds déjà ouverts). */
export const betsCloseAt = (m: { resolve_at?: string | null; opens_at: string; duration_min: number | string }): number => {
  const min = Number(m.duration_min);
  const end = m.resolve_at ? Date.parse(m.resolve_at) : Date.parse(m.opens_at) + min * 60_000;
  return end - betCutoffMin(min) * 60_000;
};
