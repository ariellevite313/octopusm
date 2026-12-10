import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "./types";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet: { name: string; value: string; options: unknown }[]) {
          try {
                      cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options as any)
            );
          } catch { /* cookie set failed in RSC — safe to ignore */ }
        },
      },
      global: {
        fetch: (url: RequestInfo | URL, options: RequestInit = {}) =>
          fetch(url, { ...options, cache: "no-store" }),
      },
    }
  );
}

/** Admin client — bypasses RLS. Only use server-side after auth checks. */
export function createAdminClient() {
  // Adresse interne de la base (ex. http://localhost:8000) : les écritures du serveur ne passent pas par l'adresse publique,
  // qui peut ainsi refuser toute écriture venant de l'extérieur. Sans variable, adresse publique comme avant.
  const internal = process.env.SUPABASE_INTERNAL_URL?.replace(/\/+$/, "");
  const pub = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/+$/, "");
  const client = createSupabaseClient<Database>(internal || pub, process.env.SUPABASE_SERVICE_KEY!);
  if (internal && internal !== pub) {
    // Les liens publics des fichiers (images…) gardent l'adresse publique
    const from = client.storage.from.bind(client.storage);
    client.storage.from = ((bucket: string) => {
      const api = from(bucket);
      const getPublicUrl = api.getPublicUrl.bind(api);
      api.getPublicUrl = ((...args: Parameters<typeof getPublicUrl>) => {
        const r = getPublicUrl(...args);
        r.data.publicUrl = r.data.publicUrl.replace(internal, pub);
        return r;
      }) as typeof getPublicUrl;
      return api;
    }) as typeof client.storage.from;
  }
  return client;
}
