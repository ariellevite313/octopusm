/**
 * L'animation d'entrée passe avant tout : les fenêtres (âge, tutoriel, cadeaux…) attendent qu'elle soit finie.
 * Elle dure environ 1,15 s depuis l'ouverture de la page ; déjà vue dans la session, rien n'attend.
 */
const SPLASH_MS = 1250;

export function splashLeft(): number {
  if (typeof document === "undefined" || document.documentElement.classList.contains("om-splashed")) return 0;
  return Math.max(0, SPLASH_MS - performance.now());
}

/** Lance cb après l'animation d'entrée ; renvoie de quoi annuler */
export function afterSplash(cb: () => void): () => void {
  const left = splashLeft();
  if (!left) { cb(); return () => {}; }
  const t = setTimeout(cb, left);
  return () => clearTimeout(t);
}
