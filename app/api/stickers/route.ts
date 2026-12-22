/**
 * Stickers personnels (comme WhatsApp).
 * GET  /api/stickers : mes stickers et mes favoris (stickers enregistrés).
 * POST /api/stickers (multipart « file ») : WebP ou PNG transparent, ou GIF animé (vidéo), 1,5 Mo au plus.
 */
import { serverError } from "@/lib/api-error";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { moderateImage, sniffImage } from "@/lib/moderation";
import { imageComplete, INCOMPLETE_IMAGE } from "@/lib/image-check";

const MAX_BYTES = 1.5 * 1024 * 1024, MAX_PER_USER = 150;
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return NextResponse.json({ stickers: [], saved: [] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [{ data }, { data: saves }] = await Promise.all([
    admin.from("user_stickers").select("id, animated").eq("wallet", s.wallet).eq("hidden", false).order("created_at", { ascending: false }).limit(MAX_PER_USER),
    admin.from("sticker_saves").select("url").eq("wallet", s.wallet).order("created_at", { ascending: false }).limit(200),
  ]);
  return NextResponse.json({
    stickers: ((data ?? []) as { id: string; animated: boolean }[]).map((x) => ({ id: x.id, url: `/api/stickers/${x.id}/img`, animated: x.animated })),
    saved: ((saves ?? []) as { url: string }[]).map((x) => x.url),
  });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "sticker-create", 30, 60 * 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: "Invalid form" }, { status: 400 }); }
  const f = form.get("file");
  if (!f || typeof f !== "object" || !("arrayBuffer" in f)) return NextResponse.json({ error: "Add an image" }, { status: 400 });
  if ((f as File).size > MAX_BYTES) return NextResponse.json({ error: "Sticker too large (max 1.5 MB)" }, { status: 400 });
  const bytes = await (f as File).arrayBuffer();
  const real = sniffImage(new Uint8Array(bytes));
  if (!real || real === "image/jpeg") return NextResponse.json({ error: "This file is not a valid sticker" }, { status: 400 });
  if (!(await imageComplete(bytes))) return NextResponse.json({ error: INCOMPLETE_IMAGE }, { status: 400 });
  if ((await moderateImage(bytes, real)) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { count } = await admin.from("user_stickers").select("id", { count: "exact", head: true }).eq("wallet", s.wallet).eq("hidden", false);
  if ((count ?? 0) >= MAX_PER_USER) return NextResponse.json({ error: "You have too many stickers. Delete some first." }, { status: 400 });
  const path = `stickers/${s.wallet}/${crypto.randomUUID()}.${real.split("/")[1]}`;
  const { error: up } = await admin.storage.from("post-images").upload(path, bytes, { contentType: real, cacheControl: "31536000" });
  if (up) return serverError("stickers", up);
  const { data, error } = await admin.from("user_stickers").insert({ wallet: s.wallet, path, animated: real === "image/gif" }).select("id, animated").single();
  // Table pas encore créée sur le serveur (migration à lancer) : message clair au lieu de l'erreur brute
  if (error) return NextResponse.json({ error: /schema cache|does not exist/i.test(error.message) ? "This feature is being set up, try again later." : "Something went wrong" }, { status: /schema cache|does not exist/i.test(error.message) ? 503 : 500 });
  return NextResponse.json({ id: data.id, url: `/api/stickers/${data.id}/img`, animated: data.animated });
}
