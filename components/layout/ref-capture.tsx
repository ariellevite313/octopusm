"use client";

import { useEffect } from "react";

/**
 * Captures the ?ref= query param on page load and persists it in sessionStorage
 * so it survives navigation before the user connects their wallet.
 */
export function RefCapture() {
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) {
      sessionStorage.setItem("referral_code", ref);
    }
  }, []);
  // Mises payées dont l'enregistrement a été interrompu (page fermée, réseau coupé) : on termine l'envoi
  useEffect(() => {
    const id = setTimeout(() => { try { if (localStorage.getItem("om-paid-bets")) void import("@/lib/market/record-paid").then((m) => m.resumePaid()); } catch { /* stockage indisponible */ } }, 4000);
    return () => clearTimeout(id);
  }, []);
  return null;
}
