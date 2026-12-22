import { serverError } from "@/lib/api-error";
import { isBanned, moderateImage, sniffImage } from "@/lib/moderation";
import { limited } from "@/lib/limit";
import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  { const lim = await limited(req, "avatar", 10, 600_000); if (lim) return lim; }
  try {
  // Verify session
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: { user } } = await (supabase as any).auth.getUser();
  const wallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!wallet) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });

  const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (!allowed.includes(file.type))
    return NextResponse.json({ error: "Invalid file type. Use JPG, PNG, WEBP or GIF." }, { status: 400 });
  // Photo animée (GIF) : jusqu'à 6 Mo, elle est réduite ici ; image fixe : 4 Mo
  if (file.size > (file.type === "image/gif" ? 6 : 4) * 1024 * 1024)
    return NextResponse.json({ error: file.type === "image/gif" ? "File too large. Max 6MB." : "File too large. Max 4MB." }, { status: 400 });

  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${wallet}/avatar.${ext}`;

  // Use admin client to bypass RLS on storage
  const admin = createAdminClient() as any;
  const arrayBuffer = await file.arrayBuffer();
  // Type réel lu dans les octets du fichier (le type annoncé par le navigateur peut mentir)
  const realType = sniffImage(new Uint8Array(await file.arrayBuffer()));
  if (!realType) return NextResponse.json({ error: "Invalid image file" }, { status: 400 });
  // Compte suspendu ou image interdite : refusée comme pour les posts
  if (await isBanned(wallet, true)) return NextResponse.json({ error: "This account is suspended" }, { status: 403 });
  if ((await moderateImage(arrayBuffer, realType).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
  // GIF animé : zone choisie découpée ici (toutes les images gardées) et réduit à 400 px, pour rester léger
  let bytes: ArrayBuffer | Buffer = arrayBuffer;
  if (realType === "image/gif") {
    try {
      const sharp = (await import("sharp")).default;
      let img = sharp(Buffer.from(arrayBuffer), { animated: true, limitInputPixels: 50_000_000 });
      const meta = await img.metadata();
      const W = meta.width ?? 0, H = meta.pageHeight ?? meta.height ?? 0;
      const crop = formData.get("crop");
      if (typeof crop === "string" && W && H) {
        const c = JSON.parse(crop) as { x: number; y: number; w: number; h: number };
        const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
        const x = Math.min(Math.max(0, n(c.x)), W - 1), y = Math.min(Math.max(0, n(c.y)), H - 1);
        const w = Math.max(1, Math.min(W - x, n(c.w))), h = Math.max(1, Math.min(H - y, n(c.h)));
        img = img.extract({ left: x, top: y, width: w, height: h });
      }
      bytes = await img.resize(400, 400, { fit: "cover" }).gif({ effort: 4 }).toBuffer();
    } catch { /* découpage impossible : le GIF part tel quel */ }
  }
  const { error } = await admin.storage
    .from("avatars")
    .upload(path, bytes, { contentType: realType, upsert: true });

  if (error) return serverError("profile/avatar", error);

  const { data: urlData } = admin.storage.from("avatars").getPublicUrl(path);
  return NextResponse.json({ url: `${urlData.publicUrl}?t=${Date.now()}` });
  } catch (err) {
    console.error("[avatar] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
