/**
 * Statuts (24 h, comme WhatsApp).
 * GET  /api/statuses : statuts en cours, groupés par compte (moi d'abord, puis non vus, comptes suivis en premier).
 * POST /api/statuses (multipart) : kind=image + image (JPG/PNG/WEBP ≤ 5 Mo) + body (légende), ou kind=text + body + bg.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { getProfiles } from "@/lib/profiles";
import { moderateImage, moderateText, sniffImage } from "@/lib/moderation";
import { imageComplete, INCOMPLETE_IMAGE } from "@/lib/image-check";
import { dangerousLinkIn } from "@/lib/link-safety-server";
import { OFFICIAL_STORY_WALLETS } from "@/lib/official";
import { groupStatuses, STATUS_BGS, STATUS_MAX_BODY, STATUS_MAX_BYTES } from "@/lib/statuses";

export const dynamic = "force-dynamic";

export async function GET() {
   
  const admin = createAdminClient() as any;
  const raw = await getWalletAddress().catch(() => null);
  const me = raw && /^0x[0-9a-fA-F]{40}$/.test(raw) ? raw.toLowerCase() : raw;
  const active = () => admin.from("statuses").select("id, wallet, kind, media_url, body, bg, created_at").eq("hidden", false).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
  // Les stories officielles sont lues à part : elles restent visibles par tous, même avec des centaines d'autres statuts
  const [{ data: recent }, { data: official }] = await Promise.all([active().limit(400), active().in("wallet", [...OFFICIAL_STORY_WALLETS]).limit(60)]);
  const rows = [...new Map([...(official ?? []), ...(recent ?? [])].map((r: { id: string }) => [r.id, r])).values()];
  const list = rows as { id: string; wallet: string; kind: "image" | "text"; media_url: string | null; body: string; bg: string | null; created_at: string }[];
  const wallets = [...new Set(list.map((r) => r.wallet))];
  const [profiles, seenRes, followRes] = await Promise.all([
    getProfiles(admin, wallets),
    me && list.length ? admin.from("status_views").select("status_id").eq("viewer", me).in("status_id", list.map((r) => r.id)) : Promise.resolve({ data: [] }),
    me ? admin.from("follows").select("following").eq("follower", me).limit(2000) : Promise.resolve({ data: [] }),
  ]);
  const groups = groupStatuses(list, {
    me,
    official: OFFICIAL_STORY_WALLETS,
    seen: new Set(((seenRes.data ?? []) as { status_id: string }[]).map((x) => x.status_id)),
    following: new Set(((followRes.data ?? []) as { following: string }[]).map((x) => x.following)),
    profile: (w) => { const p = profiles.get(w); return { name: p?.name ?? null, username: p?.username ?? null, avatar: p?.avatar_src ?? null }; },
  }).slice(0, 60);
  return NextResponse.json({ groups, me });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "status-create", 15, 60 * 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: "Invalid form" }, { status: 400 }); }
  const kind = String(form.get("kind") ?? "");
  const body = String(form.get("body") ?? "").trim().slice(0, STATUS_MAX_BODY);
  if (kind !== "image" && kind !== "text") return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  if (kind === "text" && !body) return NextResponse.json({ error: "Write something" }, { status: 400 });
  if (body && (await moderateText(body)) === "blocked") return NextResponse.json({ error: "This status goes against our rules" }, { status: 400 });
  if (body && (await dangerousLinkIn(body))) return NextResponse.json({ error: "Omero blocked a dangerous link in your message." }, { status: 400 });
   
  const admin = createAdminClient() as any;
  let media_url: string | null = null;
  if (kind === "image") {
    const f = form.get("image");
    if (!f || typeof f !== "object" || !("arrayBuffer" in f)) return NextResponse.json({ error: "Add a photo" }, { status: 400 });
    const file = f as File;
    if (file.size > STATUS_MAX_BYTES) return NextResponse.json({ error: "Image too large (max 5 MB)" }, { status: 400 });
    const bytes = await file.arrayBuffer();
    const real = sniffImage(new Uint8Array(bytes));
    if (!real || real === "image/gif") return NextResponse.json({ error: "This file is not a valid image (JPG, PNG, WEBP)" }, { status: 400 });
    if (!(await imageComplete(bytes))) return NextResponse.json({ error: INCOMPLETE_IMAGE }, { status: 400 });
    if ((await moderateImage(bytes, real)) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
    const path = `status/${s.wallet}/${crypto.randomUUID()}.${real.split("/")[1].replace("jpeg", "jpg")}`;
    const { error } = await admin.storage.from("post-images").upload(path, bytes, { contentType: real });
    // Table pas encore créée sur le serveur (migration à lancer) : message clair au lieu de l'erreur brute
  if (error) return NextResponse.json({ error: /schema cache|does not exist/i.test(error.message) ? "This feature is being set up, try again later." : "Something went wrong" }, { status: /schema cache|does not exist/i.test(error.message) ? 503 : 500 });
    media_url = admin.storage.from("post-images").getPublicUrl(path).data.publicUrl;
  }
  const bgIn = String(form.get("bg") ?? "");
  const bg = kind === "text" ? ((STATUS_BGS as readonly string[]).includes(bgIn) ? bgIn : STATUS_BGS[0]) : null;
  const { data, error } = await admin.from("statuses").insert({ wallet: s.wallet, kind, media_url, body, bg }).select("id").single();
  // Table pas encore créée sur le serveur (migration à lancer) : message clair au lieu de l'erreur brute
  if (error) return NextResponse.json({ error: /schema cache|does not exist/i.test(error.message) ? "This feature is being set up, try again later." : "Something went wrong" }, { status: /schema cache|does not exist/i.test(error.message) ? 503 : 500 });
  return NextResponse.json({ id: data.id });
}
