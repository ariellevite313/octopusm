"use client";

/** Profil : le post épinglé (le propriétaire peut le désépingler). */

export type PinnedPost = { id: string; text: string; at: string; image: string | null };

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
