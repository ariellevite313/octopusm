/** GET /api/link-preview?url= : titre, description, image et site d'un lien collé dans un post (voir lib/link-preview). */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getLinkPreview } from "@/lib/link-preview";

export async function GET(req: Request) {
  { const lim = await limited(req, "link-preview", 60, 60_000); if (lim) return lim; }
  const url = (new URL(req.url).searchParams.get("url") ?? "").slice(0, 2000);
  const v = url ? await getLinkPreview(url) : null;
  return NextResponse.json({ preview: v }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
