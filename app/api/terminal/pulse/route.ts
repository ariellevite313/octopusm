/** GET /api/terminal/pulse : nouveaux tokens, proches de la graduation, tout juste migrés (Solana et autres réseaux du Terminal). */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { pulse } from "@/lib/terminal-pulse";
import { findLogo, GT_NET, type TerminalChain } from "@/lib/terminal";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "pulse", 60); if (lim) return lim; }
  const c = new URL(req.url).searchParams.get("chain") ?? "solana";
  const chain = (c in GT_NET && GT_NET[c as TerminalChain] ? c : "solana") as TerminalChain;
  const p = await pulse(chain);
  for (const l of Object.values(p)) if (Array.isArray(l)) for (const t of l) t.logo = t.logo ?? findLogo(chain, t.mint);
  return NextResponse.json(p, { headers: { "Cache-Control": "public, max-age=10, s-maxage=15" } });
}
