/** GET /api/stickers/:id/img : l'image du sticker (redirection vers le stockage), 404 s'il a été retiré. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: row } = await admin.from("user_stickers").select("path, hidden").eq("id", id).maybeSingle();
  if (!row || row.hidden) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  const url = admin.storage.from("post-images").getPublicUrl(row.path).data.publicUrl as string;
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "public, max-age=3600" } });
}
