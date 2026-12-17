/**
 * GET  /api/squads/:id : la squad, ses membres et ma place.
 * POST /api/squads/:id { action: join | leave | pin | unpin | follow_all }
 * PATCH /api/squads/:id (formulaire) : le créateur change le logo, la bannière, le nom ou la description.
 *   join : il faut détenir au moins 1 $ du token de la squad.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { UUID_RE } from "@/lib/social/posts";
import { SQUAD_MIN_USD, heldUsd, isOpenSquad, loadTokenSquad, refreshMember, validName } from "@/lib/squads";
import { moderateImage, moderateText, sniffImage } from "@/lib/moderation";
import { isAdminCaller } from "@/lib/auth/is-admin";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const me = await getWalletAddress().catch(() => null);
  // Mes avoirs comptent tout de suite (achat récent), au plus une fois par minute
  if (me) {
    const { data: mine } = await db.from("squad_members").select("checked_at").eq("squad_id", id).eq("wallet", me).maybeSingle();
    if (mine && Date.now() - Date.parse(mine.checked_at) > 60_000) {
      const { data: sq } = await db.from("squads").select("mint").eq("id", id).maybeSingle();
      if (sq?.mint) await refreshMember(db, id, sq.mint, me).catch(() => {});
    }
  }
  const d = await loadTokenSquad(db, id).catch(() => null);
  if (!d) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
  let pinned = false;
  if (me) { const { data } = await db.from("wallets").select("profile_token_squad").eq("address", me).maybeSingle().then((r: unknown) => r, () => ({ data: null })); pinned = data?.profile_token_squad === id; }
  return NextResponse.json({ ...d, me: { wallet: me, member: !!me && d.members.some((m) => m.wallet === me), pinned } }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "squad-act", 20, 60_000); if (lim) return lim; }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: sq } = await db.from("squads").select("id, mint, creator, hidden").eq("id", id).maybeSingle();
  if (!sq || sq.hidden) return NextResponse.json({ error: "Squad not found" }, { status: 404 });

  if (action === "join") {
    const open = await isOpenSquad(db, id);
    const usd = (await heldUsd(s.wallet, sq.mint)) ?? (open ? 0 : null);
    if (usd == null) return NextResponse.json({ error: "Network busy, retrying" }, { status: 503 });
    if (!open && usd < SQUAD_MIN_USD) return NextResponse.json({ error: "Hold at least $1 of the token to join", needToken: true }, { status: 403 });
    const { error } = await db.from("squad_members").upsert({ squad_id: id, wallet: s.wallet, held_usd: usd, checked_at: new Date().toISOString() }, { onConflict: "squad_id,wallet" });
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (action === "leave") {
    if (s.wallet === sq.creator) return NextResponse.json({ error: "The creator stays in the squad" }, { status: 400 });
    await db.from("squad_members").delete().eq("squad_id", id).eq("wallet", s.wallet);
    await db.from("wallets").update({ profile_token_squad: null }).eq("address", s.wallet).eq("profile_token_squad", id);
    return NextResponse.json({ ok: true });
  }
  if (action === "pin" || action === "unpin") {
    if (action === "pin") {
      const { data: m } = await db.from("squad_members").select("wallet").eq("squad_id", id).eq("wallet", s.wallet).maybeSingle();
      if (!m) return NextResponse.json({ error: "Join the squad first" }, { status: 403 });
    }
    // Une seule squad sur le profil : afficher celle-ci retire celle du hackathon
    const patch = action === "pin" ? { profile_token_squad: id, profile_squad: null } : { profile_token_squad: null };
    const { error } = await db.from("wallets").update(patch).eq("address", s.wallet);
    if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (action === "follow_all") {
    const { data: m } = await db.from("squad_members").select("wallet").eq("squad_id", id).limit(60);
    const rows = ((m ?? []) as { wallet: string }[]).filter((x) => x.wallet !== s.wallet).map((x) => ({ follower: s.wallet, following: x.wallet }));
    if (rows.length) await db.from("follows").upsert(rows, { onConflict: "follower,following", ignoreDuplicates: true });
    return NextResponse.json({ ok: true, followed: rows.length });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "squad-edit", 12, 600_000); if (lim) return lim; }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: sq } = await db.from("squads").select("id, creator, hidden").eq("id", id).maybeSingle();
  if (!sq || sq.hidden) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
  if (sq.creator !== s.wallet && !(await isAdminCaller().catch(() => false))) return NextResponse.json({ error: "Only the squad creator can edit it" }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const patch: Record<string, string | null> = {};
  const name = form.get("name"), description = form.get("description");
  if (typeof name === "string" && name.trim()) {
    if (!validName(name)) return NextResponse.json({ error: "Name: 3 to 24 letters, numbers, spaces" }, { status: 400 });
    patch.name = name.trim();
  }
  if (typeof description === "string") patch.description = description.trim().slice(0, 200);
  // Même contrôle qu'à la création
  if ((patch.name || patch.description) && (await moderateText(`${patch.name ?? ""}\n${patch.description ?? ""}`).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This squad goes against our rules" }, { status: 400 });
  for (const [field, col, max] of [["logo", "logo_url", 4], ["banner", "banner_url", 6]] as const) {
    const f = form.get(field);
    if (f === "remove" && field === "banner") { patch[col] = null; continue; }
    if (!(f instanceof File) || f.size === 0) continue;
    if (f.size > max * 1024 * 1024) return NextResponse.json({ error: `Image too heavy (max ${max} MB)` }, { status: 400 });
    const bytes = new Uint8Array(await f.arrayBuffer());
    const type = sniffImage(bytes);
    if (!type) return NextResponse.json({ error: "Invalid image file" }, { status: 400 });
    if ((await moderateImage(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, type).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
    const path = `squads/${id}/${field}-${Date.now()}.${EXT[type]}`;
    const up = await db.storage.from("avatars").upload(path, bytes, { contentType: type, upsert: true });
    if (up.error) return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    patch[col] = db.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }
  if (!Object.keys(patch).length) return NextResponse.json({ ok: true });
  const { error } = await db.from("squads").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message.includes("banner_url") ? "Banner not available yet" : "Could not update right now" }, { status: 500 });
  return NextResponse.json({ ok: true, ...patch });
}
