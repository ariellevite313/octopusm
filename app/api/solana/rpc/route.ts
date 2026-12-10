import { NextResponse } from "next/server";
import { guardRpc, SOLANA_METHODS } from "@/lib/rpc-guard";

/**
 * POST /api/solana/rpc
 * Server-side Solana JSON-RPC proxy.
 *
 * Why: public RPC endpoints block browser requests (CORS, 403, rate limits).
 * This proxy runs server-side where those restrictions don't apply.
 *
 * The client sends the exact JSON-RPC body; we forward it to the configured
 * RPC endpoint and return the response. The API key never reaches the browser.
 */

// Priority order: env var first (Helius / QuickNode), then reliable public fallbacks
// that work from a server (no CORS issues server-side).
function getRpcUrls(): string[] {
  const envUrl = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  const fallbacks = [
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
    "https://rpc.ankr.com/solana",
  ];
  return envUrl ? [envUrl, ...fallbacks] : fallbacks;
}

// Dans les journaux, seulement l'hôte : l'adresse complète contient souvent la clé API
const hostOf = (u: string) => { try { return new URL(u).host; } catch { return "rpc"; } };

export async function POST(req: Request) {
  // Origine, taille, méthodes autorisées et limite par IP (voir lib/rpc-guard.ts)
  const g = await guardRpc(req, { name: "solana", methods: SOLANA_METHODS, perMinute: 240 });
  if (!g.ok) return g.response;
  const body = g.body;

  const rpcUrls = getRpcUrls();
  const errors: string[] = [];

  for (const url of rpcUrls) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        // 10s timeout via AbortController
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        errors.push(`${hostOf(url)} → HTTP ${res.status}: ${text.slice(0, 200)}`);
        continue;
      }

      const data = await res.json();

      // Some RPCs return 200 but with an error in the JSON-RPC body.
      // Propagate these so the client can handle them (e.g. insufficient funds).
      // But still return 200 — it's a valid JSON-RPC response.
      return NextResponse.json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${hostOf(url)} → ${msg.replaceAll(url, hostOf(url))}`);
    }
  }

  // All endpoints failed
  console.error("[solana/rpc] All RPC endpoints failed:", errors);
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32603,
        message: "All Solana RPC endpoints are unavailable. Try again in a moment.",
      },
    },
    { status: 503 }
  );
}
