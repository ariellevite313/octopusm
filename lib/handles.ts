/**
 * Identifiants @ : les liens de profil partagés utilisent l'identifiant (omdot.fun/@omero), pas l'adresse du wallet.
 * Un identifiant est unique sans tenir compte des majuscules (index wallets_username_lower_uniq).
 */
import { createAdminClient } from "@/lib/supabase/server";

export const HANDLE_RE = /^[A-Za-z0-9_]{3,30}$/;
const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, EVM_RE = /^0x[0-9a-fA-F]{40}$/;

/** Adresse depuis le paramètre d'une page de profil : adresse, identifiant ou @identifiant ; null si inconnu */
export async function resolveProfileParam(raw: string): Promise<string | null> {
  const p = decodeURIComponent(raw).trim().replace(/^@/, "");
  if (SOL_RE.test(p)) return p;
  if (EVM_RE.test(p)) return p.toLowerCase();
  if (!HANDLE_RE.test(p)) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (createAdminClient() as any).from("wallets").select("address").ilike("username", p.replace(/_/g, "\\_")).limit(1);
  return (data?.[0]?.address as string | undefined) ?? null;
}

/** Identifiant d'un wallet (pour fabriquer un lien), ou null */
export async function handleOf(wallet: string): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (createAdminClient() as any).from("wallets").select("username").eq("address", wallet).maybeSingle();
  const u = (data?.username as string | null)?.trim();
  return u && HANDLE_RE.test(u) ? u : null;
}
