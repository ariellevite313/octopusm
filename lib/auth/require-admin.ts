import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * Shared admin guard for API routes.
 * Returns null if the caller is an authenticated admin.
 * Returns a NextResponse (401 or 403) if not.
 *
 * Usage:
 *   const denied = await requireAdminApi();
 *   if (denied) return denied;
 */
export async function requireAdminApi(): Promise<NextResponse | null> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: isAdmin } = await (supabase as any).rpc("is_admin");
  if (!isAdmin) {
    await alertDenied(user.app_metadata?.wallet_address ?? user.id).catch(() => {});
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Journal : chaque écriture faite par un admin est enregistrée (qui, quoi, quand, depuis quelle IP)
  try {
    const h = await headers();
    const method = h.get("x-om-method") ?? "";
    if (method && method !== "GET" && method !== "HEAD") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (createAdminClient() as any).from("admin_audit_log").insert({
        admin_id: user.id,
        method,
        path: (h.get("x-om-path") ?? "").slice(0, 300),
        ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null,
      });
    }
  } catch { /* le journal ne bloque jamais l'action */ }

  return null;
}

/** Quelqu'un de connecté tente une action d'admin : événement enregistré, alerte aux admins (une par compte et par heure). */
async function alertDenied(wallet: string) {
  const h = await headers();
  const path = (h.get("x-om-path") ?? "").slice(0, 200);
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "").split(",")[0].trim().slice(0, 64) || null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  await db.from("security_events").insert({ kind: "admin_denied", wallet, detail: path, ip });
  const { data: admins } = await db.from("wallets").select("address").eq("role", "admin");
  const hour = new Date().toISOString().slice(0, 13);
  const rows = ((admins ?? []) as { address: string }[]).map((a) => ({
    wallet: a.address, kind: "security", actor: wallet, ref: `admin_denied:${wallet}:${hour}`,
    data: { event: "admin_denied", label: path || "/api/admin" },
  }));
  if (rows.length) await db.from("notifications").insert(rows).then(() => {}, () => {});
}
