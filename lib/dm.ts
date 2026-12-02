/** Messagerie privée : paires de wallets et règle d'accès (abonnés mutuels). Côté serveur uniquement. */
import { normWallet } from "@/lib/social/posts";

export const DM_MAX = 1000;
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
export const validWallet = (w: string) => SOL.test(w) || EVM.test(w);

/** Paire ordonnée (a < b) qui identifie une conversation */
export function dmPair(x: string, y: string): [string, string] {
  const a = normWallet(x), b = normWallet(y);
  return a < b ? [a, b] : [b, a];
}

/** Les deux se suivent l'un l'autre */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function isMutual(db: any, x: string, y: string): Promise<boolean> {
  const a = normWallet(x), b = normWallet(y);
  const [r1, r2] = await Promise.all([
    db.from("follows").select("follower").eq("follower", a).eq("following", b).maybeSingle(),
    db.from("follows").select("follower").eq("follower", b).eq("following", a).maybeSingle(),
  ]);
  return !!r1.data && !!r2.data;
}

/** Le destinataire accepte les messages privés (oui si la colonne n'existe pas encore) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function acceptsDm(db: any, wallet: string): Promise<boolean> {
  const { data } = await db.from("wallets").select("dm_open").eq("address", normWallet(wallet)).maybeSingle().then((r: unknown) => r, () => ({ data: null }));
  return data?.dm_open !== false;
}

/** Pourquoi on ne peut pas écrire (null = c'est possible) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function dmBlock(db: any, me: string, other: string): Promise<"not_mutual" | "closed" | null> {
  const [mutual, open] = await Promise.all([isMutual(db, me, other), acceptsDm(db, other)]);
  if (!mutual) return "not_mutual";
  if (!open) return "closed";
  return null;
}
