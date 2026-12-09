/**
 * Squad d'un projet du hackathon.
 *   GET  /api/hackathon/squad/:id                       la squad (équipe, votants classés, gains estimés) et ma place
 *   POST /api/hackathon/squad/:id { action: "pin" }      l'afficher à côté de mon nom (il faut en faire partie)
 *   POST /api/hackathon/squad/:id { action: "unpin" }    ne plus l'afficher
 *   POST /api/hackathon/squad/:id { action: "follow_all" } suivre tous les membres (60 au plus, sans notifications)
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { dropSquadCache, loadSquad } from "@/lib/hackathon/squad";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "squad", 60); if (lim) return lim; }
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const s = await loadSquad(db, id);
  if (!s) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
  const me = await getWalletAddress().catch(() => null);
  let pinned = false;
  if (me) {
    const { data } = await db.from("wallets").select("profile_squad").eq("address", me).maybeSingle().then((r: unknown) => r, () => ({ data: null }));
    pinned = data?.profile_squad === id;
  }
  const mine = me ? s.members.find((m) => m.wallet === norm(me)) ?? null : null;
  return NextResponse.json({ squad: s, me: { wallet: me, member: !!mine, role: mine?.role ?? null, pinned } });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "squad-act", 20, 60_000); if (lim) return lim; }
  const w = await requireWallet();
  if ("error" in w) return w.error;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  if (action === "unpin") {
    await db.from("wallets").update({ profile_squad: null }).eq("address", w.wallet).eq("profile_squad", id);
    try { revalidatePath(`/profile/${w.wallet}`); } catch { /* sans effet */ }
    return NextResponse.json({ ok: true });
  }
  dropSquadCache(id);
  const s = await loadSquad(db, id);
  if (!s) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
  if (action === "pin") {
    if (!s.members.some((m) => m.wallet === norm(w.wallet))) return NextResponse.json({ error: "Vote for this project to join its squad" }, { status: 403 });
    // Une seule squad sur le profil : celle-ci remplace une squad de token (colonne absente avant la migration : sans elle)
    let { error } = await db.from("wallets").update({ profile_squad: id, profile_token_squad: null }).eq("address", w.wallet);
    if (error) ({ error } = await db.from("wallets").update({ profile_squad: id }).eq("address", w.wallet));
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    try { revalidatePath(`/profile/${w.wallet}`); } catch { /* sans effet */ }
    return NextResponse.json({ ok: true });
  }
  if (action === "follow_all") {
    const targets = s.members.map((m) => m.wallet).filter((x) => x !== norm(w.wallet)).slice(0, 60);
    if (!targets.length) return NextResponse.json({ ok: true, followed: 0 });
    const { data: known } = await db.from("wallets").select("address").in("address", targets);
    const rows = ((known ?? []) as { address: string }[]).map((k) => ({ follower: w.wallet, following: k.address }));
    if (rows.length) await db.from("follows").upsert(rows, { onConflict: "follower,following", ignoreDuplicates: true });
    return NextResponse.json({ ok: true, followed: rows.length });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
