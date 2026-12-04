/**
 * GET /api/v1/tokens?list=trending|new|volume&limit=50   (en-tête x-om-key)
 * Tokens Solana du Terminal d'OM, avec prix, volumes, variations, réseaux sociaux et le suivi des wallets d'OM.
 */
import { terminalList, type TerminalToken } from "@/lib/terminal";
import { attachTrack } from "@/lib/wallet-track";
import { enrichDex } from "@/lib/dexscreener";
import { pErr, pJson, pOk, requirePartner } from "@/lib/v1/partner";
import { publicToken } from "@/lib/v1/tokens";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function GET(req: Request) {
  const a = await requirePartner(req, 120);
  if ("error" in a) return a.error;
  const u = new URL(req.url);
  const list = u.searchParams.get("list") ?? "trending";
  if (!["trending", "new", "volume"].includes(list)) return pErr("list must be trending, new or volume", 400);
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get("limit") ?? 50) || 50));
  const rows = (await terminalList(list as "trending" | "new" | "volume", "", "solana").catch(() => [] as TerminalToken[])).filter((t) => !t.soon && !t.href).slice(0, limit);
  await Promise.all([attachTrack(rows).catch(() => {}), enrichDex(rows).catch(() => {})]);
  return pJson({ list, tokens: rows.map(publicToken) });
}
