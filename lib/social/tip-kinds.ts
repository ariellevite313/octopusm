import { AURA_MINT } from "@/lib/aura";

export type TipKind = "omero" | "warren" | "aura";
export const isSol = (w: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);
/** Tokens possibles : l'OMERO va sur un post ; $WARREN et $AURA vont à tout wallet Solana */
export const tipKinds = (to: string, omero: boolean): TipKind[] => [...(omero ? ["omero" as const] : []), ...(isSol(to) ? ["warren" as const, ...(AURA_MINT ? ["aura" as const] : [])] : [])];
