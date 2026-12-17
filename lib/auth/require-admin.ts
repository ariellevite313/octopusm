import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { ipFromHeaders } from "@/lib/security/ip";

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
        ip: ipFromHeaders(h).slice(0, 64) || null,
      });
    }
  } catch { /* le journal ne bloque jamais l'action */ }

  return null;
}

/** Quelqu'un de connecté tente une action d'admin : événement enregistré, alerte aux admins (une par compte et par heure). */
async function alertDenied(wallet: string) {
  const h = await headers();
  const path = (h.get("x-om-path") ?? "").slice(0, 200);
  // IP posée par le serveur web (jamais le 1er saut de x-forwarded-for, falsifiable : servait à faire bannir l'IP d'un autre)
  const ip = ipFromHeaders(h).slice(0, 64) || null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  // Requête lancée par le navigateur sans que la personne le veuille (lien piégé, image <img src="/api/admin/...">,
  // redirection depuis un autre site) : notée, mais jamais comptée pour le bannissement automatique.
  // Sinon n'importe qui pouvait faire bannir un utilisateur (et ses comptes liés) en lui faisant ouvrir un lien.
  const site = h.get("sec-fetch-site"), dest = h.get("sec-fetch-dest");
  const deliberate = !site || (site === "same-origin" && (dest ?? "empty") === "empty");
  if (!deliberate) {
    await db.from("security_events").insert({ kind: "admin_denied_passive", wallet, detail: `${path} (${site ?? "?"}/${dest ?? "?"})`.slice(0, 200), ip });
    return;
  }
  await db.from("security_events").insert({ kind: "admin_denied", wallet, detail: path, ip });
  // 3 tentatives en 1 h : compte banni automatiquement (un vrai utilisateur n'appelle jamais ces adresses)
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await db.from("security_events").select("id", { count: "exact", head: true }).eq("kind", "admin_denied").eq("wallet", wallet).gte("created_at", since);
  if ((count ?? 0) >= 3 && /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(wallet)) {
    const key = wallet.startsWith("0x") ? wallet.toLowerCase() : wallet;
    const { noteWalletIp } = await import("@/lib/security/ip");
    if (ip) await noteWalletIp(wallet, ip);
    // Bannissement automatique du seul compte fautif : pas de cascade par IP (une IP de réseau mobile est partagée
    // par des milliers de personnes, un pirate pouvait faire bannir tout le monde). La cascade reste une décision d'admin.
    await db.from("banned_wallets").upsert({ wallet: key, reason: "Auto: repeated admin attempts", banned_by: "system" }, { onConflict: "wallet", ignoreDuplicates: true });
    await db.from("security_events").insert({ kind: "auto_banned", wallet: key, detail: path, ip });
  }
  const { data: admins } = await db.from("wallets").select("address").eq("role", "admin");
  const hour = new Date().toISOString().slice(0, 13);
  const rows = ((admins ?? []) as { address: string }[]).map((a) => ({
    wallet: a.address, kind: "security", actor: wallet, ref: `admin_denied:${wallet}:${hour}`,
    data: { event: "admin_denied", label: path || "/api/admin" },
  }));
  if (rows.length) await db.from("notifications").insert(rows).then(() => {}, () => {});
}
