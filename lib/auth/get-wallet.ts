import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { headers } from "next/headers";
import { isBanned } from "@/lib/moderation";
import { ipFromHeaders, isIpBlocked } from "@/lib/security/ip";

/**
 * Returns the connected wallet address for the current request.
 * Uses React.cache so the Supabase getUser() call is deduped
 * across layout + sub-pages in the same render tree.
 */
export const getWalletAddress = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const w = (user?.app_metadata?.wallet_address as string | undefined) ?? null;
  // Compte banni : traité comme déconnecté partout (aucune action possible)
  if (w && (await isBanned(w))) return null;
  // Adresse IP bloquée : aucune action possible, quel que soit le compte
  if (w) { try { if (await isIpBlocked(ipFromHeaders(await headers()))) return null; } catch { /* hors requête */ } }
  return w;
});
