/** POST /api/profile/banner, multipart "file" (JPG/PNG/WEBP/GIF ≤ 4 Mo). */
import { moderateImage, sniffImage } from "@/lib/moderation";
import { limited } from "@/lib/limit";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { revalidatePath } from "next/cache";

export async function POST(req: Request) {
  { const lim = await limited(req, "banner", 10, 600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type))
    return NextResponse.json({ error: "Invalid file type. Use JPG, PNG, WEBP or GIF." }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "File too large. Max 4MB." }, { status: 400 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${s.wallet}/banner.${ext}`;
  // Type réel lu dans les octets du fichier (le type annoncé par le navigateur peut mentir)
  const realType = sniffImage(new Uint8Array(await file.arrayBuffer()));
  if (!realType) return NextResponse.json({ error: "Invalid image file" }, { status: 400 });
  let bytes: ArrayBuffer | Buffer = await file.arrayBuffer();
  if ((await moderateImage(bytes as ArrayBuffer, realType).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
  // GIF animé recadré : la zone choisie est découpée ici, toutes les images de l'animation gardées
  const crop = form?.get("crop");
  if (realType === "image/gif" && typeof crop === "string") {
    try {
      const c = JSON.parse(crop) as { x: number; y: number; w: number; h: number };
      const sharp = (await import("sharp")).default;
      const meta = await sharp(Buffer.from(bytes), { animated: true }).metadata();
      const W = meta.width ?? 0, H = meta.pageHeight ?? meta.height ?? 0;
      const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
      const x = Math.min(Math.max(0, n(c.x)), W - 1), y = Math.min(Math.max(0, n(c.y)), H - 1);
      const w = Math.max(1, Math.min(W - x, n(c.w))), h = Math.max(1, Math.min(H - y, n(c.h)));
      const outW = Math.min(1200, w);
      bytes = await sharp(Buffer.from(bytes), { animated: true, limitInputPixels: 50_000_000 })
        .extract({ left: x, top: y, width: w, height: h })
        .resize(outW, Math.round(outW / 3), { fit: "cover" })
        .gif({ effort: 4 })
        .toBuffer();
    } catch { /* recadrage impossible : le GIF part tel quel */ }
  }
  const { error } = await admin.storage.from("avatars").upload(path, bytes, { contentType: realType, upsert: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const url = `${admin.storage.from("avatars").getPublicUrl(path).data.publicUrl}?t=${Date.now()}`;
  const { error: upd } = await admin.from("wallets").update({ banner_src: url }).eq("address", s.wallet);
  if (upd) return NextResponse.json({ error: upd.message }, { status: 500 });
  revalidatePath(`/profile/${s.wallet}`);
  return NextResponse.json({ url });
}

/** DELETE /api/profile/banner : retire la bannière (le profil revient au fond par défaut). */
export async function DELETE(req: Request) {
  { const lim = await limited(req, "banner", 10, 600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { error } = await admin.from("wallets").update({ banner_src: null }).eq("address", s.wallet);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await admin.storage.from("avatars").remove(["jpg", "png", "webp", "gif"].map((e) => `${s.wallet}/banner.${e}`)).catch(() => {});
  revalidatePath(`/profile/${s.wallet}`);
  return NextResponse.json({ ok: true });
}
