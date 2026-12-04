/**
 * Webhooks des apps partenaires : OM envoie un POST JSON à leur adresse quand un événement arrive.
 *   En-têtes : x-om-event (nom), x-om-delivery (id), x-om-signature (HMAC-SHA256 du corps avec le secret « whsec_… », en hex)
 *   Corps : { id, event, created_at, data }
 * Les envois ratés sont refaits (1, 5, 30 min, 2 h, 12 h), puis abandonnés. Aucun envoi ne bloque l'action d'origine.
 */
import { createHmac } from "node:crypto";
import { pdb } from "@/lib/v1/partner";
import { publicHttpsError, safeHttps } from "@/lib/mcp/fetch-image";

export const WEBHOOK_EVENTS = ["token.launched", "token.graduated", "swap.large", "nft.sold", "market.created", "market.resolved"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
const RETRY_MIN = [1, 5, 30, 120, 720];

/** Met l'événement en file pour chaque app abonnée (jamais d'erreur renvoyée). */
export async function emitWebhook(event: WebhookEvent, data: Record<string, unknown>): Promise<void> {
  try {
    const db = pdb();
    const { data: subs } = await db.from("partners").select("id").eq("status", "active").not("webhook_url", "is", null).contains("webhook_events", [event]);
    const rows = ((subs ?? []) as { id: string }[]).map((p) => ({ partner_id: p.id, event, payload: { event, created_at: new Date().toISOString(), data } }));
    if (rows.length) await db.from("webhook_deliveries").insert(rows);
  } catch { /* un webhook ne bloque jamais l'action */ }
}

export const signBody = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");

/** Envoie les webhooks dus (appelé par le cron). Renvoie le nombre envoyé. */
export async function deliverWebhooks(limit = 50): Promise<{ sent: number; failed: number }> {
  const db = pdb();
  const { data } = await db.from("webhook_deliveries").select("id, partner_id, event, payload, attempts").eq("status", "pending").lte("next_at", new Date().toISOString()).order("next_at").limit(limit);
  const list = (data ?? []) as { id: string; partner_id: string; event: string; payload: Record<string, unknown>; attempts: number }[];
  if (!list.length) return { sent: 0, failed: 0 };
  const { data: ps } = await db.from("partners").select("id, webhook_url, webhook_secret, status").in("id", [...new Set(list.map((d) => d.partner_id))]);
  const pm = new Map(((ps ?? []) as { id: string; webhook_url: string | null; webhook_secret: string | null; status: string }[]).map((p) => [p.id, p]));
  let sent = 0, failed = 0;
  await Promise.all(list.map(async (d) => {
    const p = pm.get(d.partner_id);
    if (!p?.webhook_url || !p.webhook_secret || p.status !== "active") { await db.from("webhook_deliveries").update({ status: "failed", last_error: "no webhook" }).eq("id", d.id); failed++; return; }
    const body = JSON.stringify({ id: d.id, ...d.payload });
    // Jamais vers une adresse interne du serveur (vérifié à chaque envoi : le DNS peut changer)
    let err: string | null = await publicHttpsError(p.webhook_url);
    if (!err) try {
      const r = await safeHttps(p.webhook_url, {
        method: "POST", timeoutMs: 8000, maxBytes: 64 * 1024, body,
        headers: { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)), "User-Agent": "OMdotfun-Webhooks/1", "x-om-event": d.event, "x-om-delivery": d.id, "x-om-signature": signBody(p.webhook_secret, body) },
      });
      if (r.status < 200 || r.status >= 300) err = `HTTP ${r.status}`;
    } catch (e) { err = e instanceof Error ? e.message.slice(0, 200) : "error"; }
    if (!err) { await db.from("webhook_deliveries").update({ status: "sent", attempts: d.attempts + 1, last_error: null }).eq("id", d.id); sent++; return; }
    const n = d.attempts + 1;
    const done = n > RETRY_MIN.length;
    await db.from("webhook_deliveries").update({ status: done ? "failed" : "pending", attempts: n, last_error: err, next_at: new Date(Date.now() + (RETRY_MIN[n - 1] ?? 0) * 60_000).toISOString() }).eq("id", d.id);
    failed++;
  }));
  // Ménage : les envois de plus de 30 jours
  await db.from("webhook_deliveries").delete().lt("created_at", new Date(Date.now() - 30 * 86400_000).toISOString()).then(() => {}, () => {});
  return { sent, failed };
}
