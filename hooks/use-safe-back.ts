"use client";
/**
 * Retour en arrière qui ne bloque jamais : si l'historique ne change pas de page (lien ouvert directement,
 * entrée en double, application tierce), on va à la page de repli.
 */
import { useCallback } from "react";
import { useRouter } from "next/navigation";

export function useSafeBack(fallback = "/") {
  const router = useRouter();
  return useCallback(() => {
    if (window.history.length <= 1) { router.push(fallback); return; }
    const here = window.location.href;
    router.back();
    setTimeout(() => { if (window.location.href === here) router.push(fallback); }, 450);
  }, [router, fallback]);
}
