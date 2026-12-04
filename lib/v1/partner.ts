/**
 * API développeurs d'OM : identification par clé (en-tête « x-om-key »), réponses JSON avec CORS ouvert,
 * limites par clé. La clé n'est jamais gardée en clair : seulement son empreinte sha256.
 */
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { rateHit } from "@/lib/rate-limit";

export const PARTNER_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-om-key",
  "Cache-Control": "no-store",
} as const;

export const pOk = () => new Response(null, { status: 204, headers: PARTNER_CORS });
export const pJson = <T,>(data: T, status = 200) => NextResponse.json(data, { status, headers: PARTNER_CORS });
export const pErr = (error: string, status: number, extra?: Record<string, unknown>) => NextResponse.json({ error, ...extra }, { status, headers: PARTNER_CORS });

export type Partner = { id: string; owner: string; name: string; payout_wallet: string; webhook_url: string | null; webhook_secret: string | null; webhook_events: string[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const pdb = () => createAdminClient() as any;
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** Nouvelle clé : « om_live_ » + 40 caractères aléatoires. Renvoyée une seule fois. */
export function newKey(): { key: string; hash: string; prefix: string } {
  const key = `om_live_${randomBytes(30).toString("base64url")}`;
  return { key, hash: hashKey(key), prefix: key.slice(0, 12) };
}

/** Partenaire de la requête (clé valide et active), ou une réponse d'erreur. Limite : `perMin` appels par minute et par clé. */
export async function requirePartner(req: Request, perMin = 120): Promise<{ partner: Partner } | { error: Response }> {
  const key = req.headers.get("x-om-key")?.trim();
  if (!key || !key.startsWith("om_live_") || key.length > 80) return { error: pErr("Missing or invalid API key (header x-om-key). Get one at https://omdot.fun/developers", 401) };
  const { data } = await pdb().from("partners").select("id, owner, name, payout_wallet, status, webhook_url, webhook_secret, webhook_events").eq("key_hash", hashKey(key)).maybeSingle();
  if (!data) return { error: pErr("Unknown API key", 401) };
  if (data.status !== "active") return { error: pErr("This API key is blocked", 403) };
  if (!(await rateHit(`partner:${data.id}`, perMin, 60_000))) return { error: pErr("Rate limit reached, slow down", 429) };
  void pdb().from("partners").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then(() => {}, () => {});
  return { partner: { id: data.id, owner: data.owner, name: data.name, payout_wallet: data.payout_wallet, webhook_url: data.webhook_url, webhook_secret: data.webhook_secret, webhook_events: data.webhook_events ?? [] } };
}

/** Clé facultative : le partenaire s'il y en a une valide, sinon null (les routes publiques restent ouvertes). */
export async function optionalPartner(req: Request): Promise<Partner | null> {
  if (!req.headers.get("x-om-key")) return null;
  const r = await requirePartner(req);
  return "partner" in r ? r.partner : null;
}

export const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
