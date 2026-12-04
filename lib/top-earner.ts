/**
 * La couronne royale (animation d'avatar, 1 milliard d'Omero) donne les avantages qui étaient ceux de l'ancienne
 * couronne du top 5 : -30 % sur les boosts en Omero, -25 % sur les frais de trading du Terminal.
 * Il faut la porter (profil) et garder au moins 1 milliard d'Omero. L'admin y a accès sans Omero.
 * Code serveur uniquement (lit la session) : le navigateur importe les chiffres depuis lib/crown-perks.
 */
import { ROYAL_CROWN_NEED, omeroBalance } from "@/lib/profile-anims";
import { isAdminCaller } from "@/lib/auth/is-admin";

// Chiffres des avantages : dans un fichier sans code serveur, que le navigateur peut aussi charger
import { CROWN_BOOST_DISCOUNT } from "@/lib/crown-perks";
export { CROWN_BOOST_DISCOUNT, CROWN_SWAP_FEE_BPS } from "@/lib/crown-perks";

const isEvm = (w: string) => /^0x[0-9a-fA-F]{40}$/.test(w);
let cache: { at: number; wallets: string[] } | null = null;

/** Les wallets qui portent la couronne royale (affichage dans le fil). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function crownWallets(db: any): Promise<string[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.wallets;
  try {
    const { data } = await db.from("wallets").select("address").eq("profile_crown", true).limit(5000);
    cache = { at: Date.now(), wallets: ((data ?? []) as { address: string }[]).map((r) => r.address) };
  } catch { cache = { at: Date.now(), wallets: cache?.wallets ?? [] }; }
  return cache.wallets;
}

/** Vrai si ce wallet a droit aux avantages : couronne royale portée et solde Omero suffisant (ou admin connecté). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function hasCrown(db: any, wallet: string | null | undefined): Promise<boolean> {
  if (!wallet) return false;
  try {
    const { data } = await db.from("wallets").select("profile_crown")[isEvm(wallet) ? "ilike" : "eq"]("address", wallet).maybeSingle();
    if (data?.profile_crown !== true) return false;
    if ((await omeroBalance(db, wallet)) >= ROYAL_CROWN_NEED) return true;
    return await isAdminCaller();
  } catch { return false; }
}

/** Prix d'un boost en Omero, réduit de 30 % pour un porteur de couronne. */
export const crownBoostCost = (cost: number, crown: boolean) => (crown ? Math.round(cost * (1 - CROWN_BOOST_DISCOUNT)) : cost);
