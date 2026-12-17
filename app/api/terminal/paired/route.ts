/** GET /api/terminal/paired?quote=<mint> : si la paire d'un token est une action réelle tokenisée, son nom et son logo. */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { stockByMint } from "@/lib/terminal-stocks";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
// SOL, USDC, USDT : paire normale, rien à afficher
const PLAIN = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);

export async function GET(req: Request) {
  { const lim = await limited(req, "paired", 60); if (lim) return lim; }
  const q = new URL(req.url).searchParams.get("quote") ?? "";
  if (!MINT.test(q) || PLAIN.has(q)) return NextResponse.json({ stock: null });
  const stock = await stockByMint(q).catch(() => null);
  return NextResponse.json({ stock }, { headers: { "Cache-Control": stock ? "public, max-age=3600" : "no-store" } });
}
