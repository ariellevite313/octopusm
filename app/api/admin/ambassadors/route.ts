/**
 * GET  /api/admin/ambassadors  Candidatures et ambassadeurs.
 * POST /api/admin/ambassadors  { wallet, action: approve | reject | remove, community?: slug, note? }
 *                               { action: settings, apply_until, results_at }  (nouvelle session de candidatures)
 *                               { wallet, action: permanent | not_permanent }  (permanent : jamais retiré par la règle des 2 mois)
 *                               { action: open_call, places, days }  (nouvel appel : ouvre tout de suite, pour ce nombre de places)
 *                               { action: close_call }  (ferme l'appel maintenant)
 *   approve : places de l'appel en cours au maximum ; community = communauté rejointe automatiquement par ses filleuls.
 */
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { createAdminClient } from "@/lib/supabase/server";
import { callSettings } from "@/lib/ambassadors";
import { inactiveOn, lastReferral } from "@/lib/ambassador-inactivity";
import { getProfiles } from "@/lib/profiles";
import { resolveProfileParam } from "@/lib/handles";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [apps, ambs, set] = await Promise.all([
    db.from("ambassador_applications").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("ambassadors").select("*"),
    callSettings(db),
  ]);
  // Nom, @identifiant et photo de chaque ambassadeur (pour la liste)
  const list = (ambs.data ?? []) as { wallet: string; active: boolean; approved_at: string; permanent?: boolean }[];
  // Dernière personne amenée, et date où l'avantage s'arrête sans nouvelle personne
  const last = await Promise.all(list.map((a) => (a.active ? lastReferral(db, a.wallet).catch(() => undefined) : Promise.resolve(undefined))));
  const prof = await getProfiles(db, list.map((a) => a.wallet)).catch(() => new Map());
  const ambassadors = list.map((a, k) => ({ ...a, last_referral: last[k] ?? null, ends_on: a.active && !a.permanent && last[k] !== undefined ? new Date(inactiveOn(a.approved_at, last[k] ?? null)).toISOString() : null, name: prof.get(a.wallet)?.name ?? null, username: prof.get(a.wallet)?.username ?? null, avatar: prof.get(a.wallet)?.avatar_src ?? null }));
  return NextResponse.json({ applications: apps.data ?? [], ambassadors, max: set.max, settings: set });
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { wallet?: string; action?: string; community?: string; note?: string; apply_until?: string; results_at?: string; places?: number; days?: number };
  // Nouvel appel : ouvert tout de suite. Les places s'ajoutent aux ambassadeurs encore actifs.
  if (b.action === "open_call" || b.action === "close_call") {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db1 = createAdminClient() as any;
    const at = new Date();
    if (b.action === "close_call") {
      const { error } = await db1.from("ambassador_settings").update({ apply_until: at.toISOString() }).eq("id", 1);
      return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
    }
    const places = Math.floor(Number(b.places)), days = Math.floor(Number(b.days));
    if (!(places >= 1 && places <= 100)) return NextResponse.json({ error: "Choose between 1 and 100 places" }, { status: 400 });
    if (!(days >= 1 && days <= 90)) return NextResponse.json({ error: "Choose between 1 and 90 days" }, { status: 400 });
    const { count, error: e1 } = await db1.from("ambassadors").select("wallet", { count: "exact", head: true }).eq("active", true);
    if (e1) return NextResponse.json({ error: e1.message }, { status: 500 });
    const until = new Date(at.getTime() + days * 86_400_000).toISOString();
    const { error } = await db1.from("ambassador_settings").upsert({ id: 1, opens_at: at.toISOString(), apply_until: until, results_at: null, new_places: places, max_places: (count ?? 0) + places }, { onConflict: "id" });
    if (error) return NextResponse.json({ error: /column|schema/i.test(error.message) ? "Run the migration 20270163_ambassador_calls.sql first" : error.message }, { status: 500 });
    return NextResponse.json({ ok: true, apply_until: until });
  }
  // Nouvelle session : date limite et date d'annonce
  if (b.action === "settings") {
    const d = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db0 = createAdminClient() as any;
    const { error } = await db0.from("ambassador_settings").upsert({ id: 1, apply_until: d(b.apply_until), results_at: d(b.results_at) }, { onConflict: "id" });
    return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
  }
  // Adresse ou @identifiant (ajout direct par l'admin)
  const wallet = (await resolveProfileParam(String(b.wallet ?? "").trim()).catch(() => null)) ?? "";
  if (!wallet) return NextResponse.json({ error: "No account found with this address or @username" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const now = new Date().toISOString();
  const note = b.note ? String(b.note).slice(0, 300) : null;

  if (b.action === "approve") {
    const { count } = await db.from("ambassadors").select("wallet", { count: "exact", head: true }).eq("active", true);
    const { max } = await callSettings(db);
    if ((count ?? 0) >= max) return NextResponse.json({ error: `All ${max} places are taken` }, { status: 409 });
    let community_id: string | null = null;
    if (b.community) {
      const { data: c } = await db.from("communities").select("id").eq("slug", String(b.community).toLowerCase()).maybeSingle();
      if (!c) return NextResponse.json({ error: "Community not found" }, { status: 404 });
      community_id = c.id;
    }
    const { error } = await db.from("ambassadors").upsert({ wallet, active: true, community_id, approved_at: now }, { onConflict: "wallet" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await db.from("ambassador_applications").update({ status: "approved", decided_at: now, note }).eq("wallet", wallet);
    await db.from("notifications").insert({ wallet, kind: "ambassador", actor: wallet }).then(() => {}, () => {});
    return NextResponse.json({ ok: true });
  }
  if (b.action === "permanent" || b.action === "not_permanent") {
    const { data: row, error } = await db.from("ambassadors").update({ permanent: b.action === "permanent", warned_at: null }).eq("wallet", wallet).eq("active", true).select("wallet");
    if (error) return NextResponse.json({ error: /column|schema/i.test(error.message) ? "Run the migration 20270163_ambassador_calls.sql first" : error.message }, { status: 500 });
    return row?.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This wallet is not an active ambassador" }, { status: 404 });
  }
  if (b.action === "reject") {
    await db.from("ambassador_applications").update({ status: "rejected", decided_at: now, note }).eq("wallet", wallet);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "remove") {
    // Retiré : dès l'achat suivant d'un filleul il retombe à 10 %, le badge et les paiements automatiques s'arrêtent.
    // On vérifie que la ligne a vraiment changé, au lieu d'afficher « Done » pour rien.
    const { data: off, error } = await db.from("ambassadors").update({ active: false }).ilike("wallet", wallet).select("wallet");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!off?.length) return NextResponse.json({ error: "This wallet is not an ambassador" }, { status: 404 });
    await db.from("ambassador_applications").update({ status: "removed", decided_at: now, note }).eq("wallet", wallet);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
