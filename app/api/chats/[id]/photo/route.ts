/**
 * POST   /api/chats/:id/photo (multipart « file ») : la photo du groupe ou de la chaîne (admins). Recadrée en carré 512 px, WebP.
 * DELETE /api/chats/:id/photo : retire la photo (retour à l'initiale en couleur).
 */
import { NextResponse } from "next/server";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/server";
import { currentAgentWallet, requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { moderateImage, sniffImage } from "@/lib/moderation";
import { imageComplete, INCOMPLETE_IMAGE } from "@/lib/image-check";
import { myRole, UUID_RE } from "@/lib/chats";

export const dynamic = "force-dynamic";
const MAX_BYTES = 5 * 1024 * 1024;

async function guard(id: string) {
  const s = await requireWallet();
  if ("error" in s) return { error: s.error };
  if (currentAgentWallet()) return { error: NextResponse.json({ error: "Not available to AI agents" }, { status: 403 }) };
  if (!UUID_RE.test(id)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const role = await myRole(db, id, s.wallet);
  if (role !== "owner" && role !== "admin") return { error: NextResponse.json({ error: "Only admins can change the photo" }, { status: 403 }) };
  return { db };
}

const pathOf = (url: unknown) => String(url ?? "").match(/\/avatars\/(chats\/[^?]+)$/)?.[1] ?? null;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "chat-photo", 10, 600_000); if (lim) return lim; }
  const id = (await params).id;
  const g = await guard(id);
  if ("error" in g) return g.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "No file provided" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image too large (max 5 MB)" }, { status: 400 });
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const real = sniffImage(bytes);
  if (!real) return NextResponse.json({ error: "This file is not a valid image (JPG, PNG, WEBP, GIF)" }, { status: 400 });
  if (!(await imageComplete(bytes))) return NextResponse.json({ error: INCOMPLETE_IMAGE }, { status: 400 });
  if ((await moderateImage(buf, real).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
  // Carré 512 px, première image seulement pour un GIF
  const out = await sharp(bytes, { animated: false }).rotate().resize(512, 512, { fit: "cover" }).webp({ quality: 86 }).toBuffer().catch(() => null);
  if (!out) return NextResponse.json({ error: "This file is not a valid image (JPG, PNG, WEBP, GIF)" }, { status: 400 });
  const path = `chats/${id}-${Date.now()}.webp`;
  const { error } = await g.db.storage.from("avatars").upload(path, out, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
  if (error) { console.error("[chat-photo]", error.message); return NextResponse.json({ error: "Could not upload right now" }, { status: 500 }); }
  const url = g.db.storage.from("avatars").getPublicUrl(path).data.publicUrl as string;
  const { data: prev } = await g.db.from("chats").select("avatar_url").eq("id", id).maybeSingle();
  await g.db.from("chats").update({ avatar_url: url }).eq("id", id);
  // L'ancienne photo est retirée du stockage
  const old = pathOf(prev?.avatar_url);
  if (old && old !== path) await g.db.storage.from("avatars").remove([old]).then(() => {}, () => {});
  return NextResponse.json({ ok: true, url });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const g = await guard(id);
  if ("error" in g) return g.error;
  const { data: prev } = await g.db.from("chats").select("avatar_url").eq("id", id).maybeSingle();
  await g.db.from("chats").update({ avatar_url: null }).eq("id", id);
  const old = pathOf(prev?.avatar_url);
  if (old) await g.db.storage.from("avatars").remove([old]).then(() => {}, () => {});
  return NextResponse.json({ ok: true });
}
