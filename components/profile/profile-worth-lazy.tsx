"use client";

/** Le graphique (recharts) se charge après la page : le profil s'affiche tout de suite, la place est déjà réservée. */
import dynamic from "next/dynamic";

export const ProfileWorth = dynamic(() => import("./profile-worth").then((m) => m.ProfileWorth), {
  ssr: false,
  loading: () => <div className="h-[230px] pt-1" aria-hidden />,
});
