"use client";

import { useEffect, useState } from "react";

const memo = new Map<string, Promise<string | null>>();

/** Identifiant @ d'un wallet (null s'il n'en a pas) : pour partager le profil avec omdot.fun/@nom plutôt que l'adresse */
export function useHandle(wallet: string, known?: string | null): string | null {
  const [h, setH] = useState<string | null>(known ?? null);
  useEffect(() => {
    if (known !== undefined) { setH(known ?? null); return; }
    let p = memo.get(wallet);
    if (!p) { p = fetch(`/api/users/card?wallet=${encodeURIComponent(wallet)}`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.username ?? null).catch(() => null); memo.set(wallet, p); }
    let off = false;
    void p.then((v) => { if (!off) setH(v); });
    return () => { off = true; };
  }, [wallet, known]);
  return h;
}
