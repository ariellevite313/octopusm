/** POST /api/admin/blocked-domains { domain, reason?, remove? } : un admin bloque (ou débloque) un site ; tous ses liens deviennent non cliquables. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { baseDomain } from "@/lib/link-safety";

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { domain?: string; reason?: string; remove?: boolean };
  let host = String(b.domain ?? "").trim().toLowerCase();
  try { host = new URL(/^https?:/i.test(host) ? host : `https://${host}`).hostname; } catch { /* vérifié dessous */ }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return NextResponse.json({ error: "Invalid domain" }, { status: 400 });
  const domain = baseDomain(host);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { error } = b.remove
    ? await db.from("blocked_domains").delete().eq("domain", domain)
    : await db.from("blocked_domains").upsert({ domain, reason: String(b.reason ?? "").trim().slice(0, 200) || null });
  if (error) return NextResponse.json({ error: "Failed" }, { status: 500 });
  return NextResponse.json({ ok: true, domain });
}
