/**
 * Côté Aido (aidocircle.com et son application), sans session OM ni cookie :
 * GET  /api/v1/aido-link?code=…    : le compte OM qui demande la liaison, à montrer avant de signer
 * GET  /api/v1/aido-link?address=… : le compte OM relié à ce wallet Aido (déjà public sur le profil OM), ou null
 * GET  /api/v1/aido-link?login=1   : identifiant public de connexion d'OM (X, GitHub, Twitch), pour que ces comptes retrouvent leur wallet dans Aido
 * POST /api/v1/aido-link { token, address } : même personne connectée dans Aido avec son compte OM, relie en un geste (le jeton prouve les deux wallets)
 * POST /api/v1/aido-link { code, message, signature } : confirme. Le code dit quel compte OM, la signature prouve le wallet Aido.
 */
import { createAdminClient } from "@/lib/supabase/server";
import { cleanCode } from "@/lib/aido-link";
import { linkSigned, saveLink } from "@/lib/aido-link-server";
import { avatarOr } from "@/lib/default-avatar";
import { getProfiles } from "@/lib/profiles";
import { privyWallets } from "@/lib/privy-wallets";
import { rateHit } from "@/lib/rate-limit";
import { getIp } from "@/lib/v1/helpers";

export const dynamic = "force-dynamic";
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" };
const out = (body: unknown, status = 200) => Response.json(body, { status, headers: H });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;
const EXPIRED = { error: "This code has expired. Start again from OMdotfun.", code: "expired" };

async function account(d: unknown, wallet: string) {
  const p = (await getProfiles(d, [wallet]).catch(() => new Map())).get(wallet) as { name: string | null; avatar_src: string | null } | undefined;
  const src = avatarOr(p?.avatar_src);
  return { wallet, name: p?.name ?? null, avatar: src.startsWith("/") ? `https://omdot.fun${src}` : src, url: `https://omdot.fun/profile/${wallet}` };
}

export function OPTIONS() { return new Response(null, { status: 204, headers: H }); }

export async function GET(req: Request) {
  // Peu d'essais par minute : un code ne se devine pas
  if (!(await rateHit(`aido-v1:${getIp(req)}`, 30, 60_000))) return out({ error: "Too many requests, slow down" }, 429);
  const q = new URL(req.url).searchParams, d = db();
  if (q.get("login")) return out({ app_id: process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? null });
  const address = q.get("address");
  if (address !== null) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return out({ error: "Invalid address" }, 400);
    const { data, error } = await d.from("aido_links").select("wallet").eq("aido_address", address.toLowerCase()).maybeSingle();
    if (error) return out({ error: "Try again" }, 503);
    return out({ om: data ? await account(d, data.wallet) : null });
  }
  const code = cleanCode(q.get("code"));
  if (!code) return out({ error: "Invalid code", code: "invalid" }, 400);
  const { data, error } = await d.from("aido_link_codes").select("wallet").eq("code", code).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) return out({ error: "Try again" }, 503);
  return data ? out({ om: await account(d, data.wallet) }) : out(EXPIRED, 404);
}

export async function POST(req: Request) {
  if (!(await rateHit(`aido-v1p:${getIp(req)}`, 15, 60_000))) return out({ error: "Too many requests, slow down" }, 429);
  const b = (await req.json().catch(() => ({}))) as { code?: unknown; message?: unknown; signature?: unknown; token?: unknown; address?: unknown };
  if (b.token !== undefined) {
    const w = await privyWallets(b.token);
    if (!w?.sol || !w.evm || typeof b.address !== "string" || w.evm.toLowerCase() !== b.address.toLowerCase()) return out({ error: "Sign in again with your OMdotfun account" }, 401);
    const x = db(), { data: known, error: e } = await x.from("wallets").select("address").eq("address", w.sol).maybeSingle();
    if (e) return out({ error: "Try again" }, 503);
    if (!known) return out({ error: "Open OMdotfun once with this account first" }, 404);
    const r = await saveLink(x, w.sol, w.evm.toLowerCase(), { message: "same OM account", signature: "privy-session" });
    return r.ok ? out({ ok: true, om: await account(x, w.sol), aido_handle: r.aido_handle }) : out({ error: r.error }, r.status);
  }
  const code = cleanCode(b.code);
  if (!code) return out({ error: "Invalid code", code: "invalid" }, 400);
  const d = db(), now = new Date().toISOString();
  // Le code est pris d'abord (une seule fois), puis rendu si la liaison échoue pour pouvoir réessayer
  const { data, error } = await d.from("aido_link_codes").update({ used_at: now }).eq("code", code).is("used_at", null).gt("expires_at", now).select("wallet").maybeSingle();
  if (error) return out({ error: "Try again" }, 503);
  if (!data) return out(EXPIRED, 404);
  const r = await linkSigned(d, data.wallet, b.message, b.signature);
  if (!r.ok) {
    await d.from("aido_link_codes").update({ used_at: null }).eq("code", code);
    return out({ error: r.error }, r.status);
  }
  return out({ ok: true, om: await account(d, data.wallet), aido_handle: r.aido_handle });
}
