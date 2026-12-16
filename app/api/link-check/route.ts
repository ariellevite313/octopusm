/** GET /api/link-check?url= : verdict du vérificateur de liens d'Omero (sûr, inconnu, suspect, dangereux) et ses raisons. */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { checkLinkDeep } from "@/lib/link-safety-server";

export async function GET(req: Request) {
  { const lim = await limited(req, "link-check", 60, 60_000); if (lim) return lim; }
  const url = (new URL(req.url).searchParams.get("url") ?? "").slice(0, 2000);
  if (!url) return NextResponse.json({ error: "Missing url" }, { status: 400 });
  return NextResponse.json(await checkLinkDeep(url));
}
