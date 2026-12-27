/**
 * GET    /api/aido-link : mon compte Aido relié (ou null). Lu en boucle pendant que la personne confirme dans Aido.
 * PUT    /api/aido-link : commence la liaison. Wallet 0x qui a déjà un profil Aido : relié tout de suite. Sinon, un code de 10 minutes.
 * POST   /api/aido-link { message, signature } : relier avec une signature faite ici (MetaMask dans ce navigateur).
 * DELETE /api/aido-link : retirer le lien.
 * La confirmation depuis Aido arrive sur /api/v1/aido-link.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { rateHit } from "@/lib/rate-limit";
import { aidoLinkUrl, CODE_MINUTES } from "@/lib/aido-link";
import { linkSigned, newCode, saveLink, type LinkResult } from "@/lib/aido-link-server";

export const dynamic = "force-dynamic";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;
const send = (r: LinkResult) => (r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: r.status }));

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { data, error } = await db().from("aido_links").select("aido_address, aido_handle").eq("wallet", s.wallet).maybeSingle();
  if (error) return NextResponse.json({ error: "Try again" }, { status: 503 });
  return NextResponse.json({ link: data ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  if (!(await rateHit(`aido-code:${s.wallet}`, 10, 600_000))) return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  // Même wallet des deux côtés : la session OM prouve déjà qu'il est à cette personne
  if (/^0x[0-9a-fA-F]{40}$/.test(s.wallet)) {
    const r = await saveLink(db(), s.wallet, s.wallet.toLowerCase(), { message: "same wallet", signature: "om-session" });
    if (r.ok) return send(r);
  }
  const d = db();
  await d.from("aido_link_codes").delete().eq("wallet", s.wallet);
  const code = newCode();
  const { error } = await d.from("aido_link_codes").insert({ code, wallet: s.wallet, expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString() });
  if (error) { console.error("[aido-link] code", error.message); return NextResponse.json({ error: "Could not start the link, try again" }, { status: 503 }); }
  return NextResponse.json({ code, url: aidoLinkUrl(code), minutes: CODE_MINUTES });
}

export async function POST(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  if (!(await rateHit(`aido-sign:${s.wallet}`, 20, 600_000))) return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { message?: unknown; signature?: unknown };
  return send(await linkSigned(db(), s.wallet, b.message, b.signature));
}

export async function DELETE() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { error } = await db().from("aido_links").delete().eq("wallet", s.wallet);
  if (error) return NextResponse.json({ error: "Could not remove the link, try again" }, { status: 503 });
  return NextResponse.json({ ok: true });
}
