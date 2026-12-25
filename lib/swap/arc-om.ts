/**
 * Arc a deux circuits d'échange :
 *  - token lancé sur OM : routeur Uniswap V4 d'OM, la part de la plateforme est déjà dans les frais du pool ;
 *  - autre token : 0x, avec le frais OM habituel (0,3 %) pris dans la même transaction.
 */
import { createAdminClient } from "@/lib/supabase/server";

/** true / false : lancé sur OM ou non ; null : la base ne répond pas (à traiter comme « on ne sait pas »). */
export async function isOmArcToken(token: string): Promise<boolean | null> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(token)) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createAdminClient() as any).from("launchpad_tokens").select("id").eq("chain", "arc").ilike("mint_address", token).limit(1);
    return error || !Array.isArray(data) ? null : data.length > 0;
  } catch { return null; }
}
