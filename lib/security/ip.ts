/**
 * Adresses IP : lecture fiable, blocage (table blocked_ips, cache 60 s) et suivi des connexions (wallet_ips).
 */
import { createAdminClient } from "@/lib/supabase/server";

/** « ::ffff:1.2.3.4 » et « 1.2.3.4 » sont la même adresse. */
export const normIp = (ip: string | null | undefined) => (ip ?? "").trim().replace(/^::ffff:/i, "");

/** IP du visiteur : celle posée par le serveur web (x-real-ip), sinon le dernier saut de x-forwarded-for. */
export function ipFromHeaders(h: Headers): string {
  return normIp(h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "");
}

let cache: { at: number; set: Set<string> } | null = null;
export async function isIpBlocked(ip: string): Promise<boolean> {
  const k = normIp(ip);
  if (!k) return false;
  if (!cache || Date.now() - cache.at > 60_000) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (createAdminClient() as any).from("blocked_ips").select("ip").limit(20000);
      if (!error) cache = { at: Date.now(), set: new Set(((data ?? []) as { ip: string }[]).map((r) => normIp(r.ip))) };
    } catch { /* table absente : rien de bloqué */ }
  }
  return cache?.set.has(k) ?? false;
}
export const forgetBlockedIps = () => { cache = null; };

/** Note l'IP d'une connexion (sert au bannissement en chaîne). */
export async function noteWalletIp(wallet: string, ip: string) {
  const k = normIp(ip);
  if (!wallet || !k) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (createAdminClient() as any).rpc("note_wallet_ip", { p_wallet: wallet, p_ip: k }).then(() => {}, () => {});
}

/** Bannit un wallet, bloque ses IP et bannit les comptes vus sur ces IP (jamais un admin, jamais une IP de confiance). */
export async function banWalletCascade(wallet: string, reason: string, by: string): Promise<{ ips: number; linked: number } | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient() as any).rpc("ban_wallet_cascade", { p_wallet: wallet, p_reason: reason, p_by: by });
  forgetBlockedIps();
  if (error) return null;
  return data as { ips: number; linked: number };
}
