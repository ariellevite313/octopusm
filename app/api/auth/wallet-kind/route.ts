/**
 * GET /api/auth/wallet-kind : le wallet de la session a-t-il été créé par une connexion X, GitHub ou Twitch (Privy) ?
 * Sert à retrouver le bon type de wallet quand le navigateur l'a perdu : sur ordinateur, l'extension Phantom
 * était prise à tort pour le wallet de la session, et les tips, envois et trades échouaient.
 */
import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ social: false }, { status: 401 });
  // Identité de confiance seulement (user_metadata est modifiable par l'utilisateur)
  const wallet = user.app_metadata?.wallet_address as string | undefined;
  let social = !!user.app_metadata?.privy_user_id;
  if (!social && wallet) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (createAdminClient() as any).from("x_links").select("wallet_address").eq("wallet_address", wallet).maybeSingle();
    social = !!data;
  }
  return NextResponse.json({ social, wallet: wallet ?? null }, { headers: { "Cache-Control": "no-store" } });
}
