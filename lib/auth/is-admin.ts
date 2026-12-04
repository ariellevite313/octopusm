import { createClient } from "@/lib/supabase/server";

/** Vrai si la personne connectée est admin (même règle que requireAdminApi, sans réponse ni journal). */
export async function isAdminCaller(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase as any).rpc("is_admin");
    return data === true;
  } catch { return false; }
}
