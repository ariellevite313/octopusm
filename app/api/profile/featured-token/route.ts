/**
 * POST /api/profile/featured-token { token_id?: uuid | null, squad_id?: uuid | null } : choisir ce qui s'affiche
 * à côté de son nom, un token lancé sur OMdotfun OU une squad dont on est membre (l'un remplace l'autre).
 * GET : mes squads, pour le choix.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { UUID_RE } from "@/lib/social/posts";

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: m } = await admin.from("squad_members").select("squad_id").eq("wallet", s.wallet).limit(50);
  const ids = ((m ?? []) as { squad_id: string }[]).map((r) => r.squad_id);
  if (!ids.length) return NextResponse.json({ squads: [] });
  const { data: qs } = await admin.from("squads").select("id, name, symbol, logo_url, hidden").in("id", ids);
  return NextResponse.json({ squads: ((qs ?? []) as { id: string; name: string; symbol: string | null; logo_url: string | null; hidden: boolean | null }[]).filter((q) => !q.hidden).map((q) => ({ id: q.id, name: q.name, symbol: q.symbol, logo_url: q.logo_url })) });
}

export async function POST(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { token_id, squad_id } = (await req.json().catch(() => ({}))) as { token_id?: string | null; squad_id?: string | null };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  if (squad_id) {
    if (!UUID_RE.test(squad_id)) return NextResponse.json({ error: "Invalid squad" }, { status: 400 });
    const { data: q } = await admin.from("squads").select("id, hidden").eq("id", squad_id).maybeSingle();
    const { data: mem } = await admin.from("squad_members").select("wallet").eq("squad_id", squad_id).eq("wallet", s.wallet).maybeSingle();
    if (!q || q.hidden || !mem) return NextResponse.json({ error: "Join this squad first" }, { status: 400 });
    const { error } = await admin.from("wallets").update({ featured_squad_id: squad_id, featured_token_id: null }).eq("address", s.wallet);
    if (error) return NextResponse.json({ error: "Could not save" }, { status: 500 });
    revalidatePath(`/profile/${s.wallet}`);
    return NextResponse.json({ ok: true });
  }
  if (token_id) {
    if (!UUID_RE.test(token_id)) return NextResponse.json({ error: "Invalid token" }, { status: 400 });
    const { data: t } = await admin.from("launchpad_tokens").select("id, status, is_hidden").eq("id", token_id).maybeSingle();
    if (!t || t.is_hidden || !["active", "graduating", "graduated"].includes(t.status)) {
      return NextResponse.json({ error: "Only tokens launched on OMdotfun can be featured" }, { status: 400 });
    }
  }
  const { error } = await admin.from("wallets").update({ featured_token_id: token_id ?? null }).eq("address", s.wallet);
  if (error) return NextResponse.json({ error: "Could not save" }, { status: 500 });
  // Choisir un token (ou tout retirer) enlève la squad ; sans la migration, rien à enlever
  await admin.from("wallets").update({ featured_squad_id: null }).eq("address", s.wallet).then(() => null, () => null);
  revalidatePath(`/profile/${s.wallet}`);
  return NextResponse.json({ ok: true });
}
