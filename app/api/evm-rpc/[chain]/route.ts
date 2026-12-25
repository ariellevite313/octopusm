/**
 * POST /api/evm-rpc/<chainId>
 * Relais RPC côté serveur pour les réseaux EVM du wallet OM : les RPC publics refusent souvent les navigateurs (CORS, 403).
 * Réseaux et méthodes en liste fermée ; mêmes protections que les autres relais (voir lib/rpc-guard.ts).
 */
import { NextResponse } from "next/server";
import { guardRpc, ARC_METHODS } from "@/lib/rpc-guard";

const UPSTREAM: Record<string, string[]> = {
  "5042": ["https://rpc.mainnet.arc.io"],
  "1": ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"],
  "8453": ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
  "56": ["https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com"],
  "137": ["https://polygon-bor-rpc.publicnode.com", "https://polygon-rpc.com"],
  "42161": ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
  "43114": ["https://api.avax.network/ext/bc/C/rpc", "https://avalanche-c-chain-rpc.publicnode.com"],
  "57073": ["https://rpc-gel.inkonchain.com", "https://ink.drpc.org"],
  "999": ["https://rpc.hyperliquid.xyz/evm"],
};

export async function POST(req: Request, ctx: { params: Promise<{ chain: string }> }) {
  const { chain } = await ctx.params;
  const urls = UPSTREAM[chain];
  if (!urls) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32602, message: "Unknown chain" } }, { status: 404 });
  const g = await guardRpc(req, { name: `evm${chain}`, methods: ARC_METHODS, perMinute: 240 });
  if (!g.ok) return g.response;
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(g.body), signal: AbortSignal.timeout(10_000) });
      if (res.ok) return NextResponse.json(await res.json());
    } catch { /* on essaie le suivant */ }
  }
  return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "EVM RPC unavailable, try again in a moment." } }, { status: 502 });
}
