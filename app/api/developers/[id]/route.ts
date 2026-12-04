/**
 * Une app du portail développeurs (seulement par son propriétaire).
 *   PATCH { payout_wallet?, website?, webhook_url?, webhook_events? } : réglages
 *   POST  { action: "rotate" } : nouvelle clé (l'ancienne cesse de marcher), montrée une seule fois ; secret webhook aussi
 *   DELETE : supprime l'app et sa clé
 */
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { requireWallet } from "@/lib/social/session";
import { SOL_ADDR, newKey, pdb } from "@/lib/v1/partner";
import { WEBHOOK_EVENTS } from "@/lib/v1/webhooks";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };

async function own(id: string, wallet: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await pdb().from("partners").select("id, webhook_secret").eq("id", id).eq("owner", wallet).maybeSingle();
  return data as { id: string; webhook_secret: string | null } | null;
}

export async function PATCH(req: Request, { params }: P) {
  { const lim = await limited(req, "dev-edit", 30); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { id } = await params;
  const app = await own(id, s.wallet);
  if (!app) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const row: Record<string, unknown> = {};
  if (b.payout_wallet !== undefined) { const v = String(b.payout_wallet).trim(); if (!SOL_ADDR.test(v)) return NextResponse.json({ error: "Payout wallet must be a Solana address" }, { status: 400 }); row.payout_wallet = v; }
  if (b.website !== undefined) { const v = String(b.website ?? "").trim(); if (v && !/^https:\/\/[^\s]{3,200}$/.test(v)) return NextResponse.json({ error: "Website must start with https://" }, { status: 400 }); row.website = v || null; }
  if (b.webhook_url !== undefined) {
    const v = String(b.webhook_url ?? "").trim();
    if (v && !/^https:\/\/[^\s]{3,300}$/.test(v)) return NextResponse.json({ error: "Webhook URL must start with https://" }, { status: 400 });
    row.webhook_url = v || null;
    if (v && !app.webhook_secret) row.webhook_secret = `whsec_${randomBytes(24).toString("base64url")}`;
  }
  if (b.webhook_events !== undefined) {
    if (!Array.isArray(b.webhook_events)) return NextResponse.json({ error: "Invalid events" }, { status: 400 });
    row.webhook_events = b.webhook_events.filter((e): e is string => typeof e === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(e));
  }
  const { error } = await pdb().from("partners").update(row).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not update right now" }, { status: 500 });
  return NextResponse.json({ ok: true, webhook_secret: row.webhook_secret ?? undefined });
}

export async function POST(req: Request, { params }: P) {
  { const lim = await limited(req, "dev-rotate", 10, 3600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { id } = await params;
  if (!(await own(id, s.wallet))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { action?: string };
  if (b.action === "webhook-secret") {
    const secret = `whsec_${randomBytes(24).toString("base64url")}`;
    await pdb().from("partners").update({ webhook_secret: secret }).eq("id", id);
    return NextResponse.json({ webhook_secret: secret });
  }
  if (b.action !== "rotate") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const k = newKey();
  const { error } = await pdb().from("partners").update({ key_hash: k.hash, key_prefix: k.prefix }).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not rotate right now" }, { status: 500 });
  return NextResponse.json({ key: k.key, key_prefix: k.prefix });
}

export async function DELETE(req: Request, { params }: P) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { id } = await params;
  if (!(await own(id, s.wallet))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await pdb().from("partners").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}
