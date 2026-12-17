import { NextResponse } from "next/server";
import { solanaConnection } from "@/lib/solana/rpc";
import { PublicKey } from "@solana/web3.js";
import { limited } from "@/lib/limit";


function tryPublicKey(str: string): PublicKey | null {
  try { return new PublicKey(str); } catch { return null; }
}

export async function GET(req: Request) {
  // Limite par IP : chaque appel consomme le RPC payant
  { const lim = await limited(req, "sol-balance", 60); if (lim) return lim; }
  const { searchParams } = new URL(req.url);
  const wallet = searchParams.get("wallet");
  const mint   = searchParams.get("mint");

  if (!wallet) {
    return NextResponse.json({ error: "Missing wallet" }, { status: 400 });
  }

  const walletPk = tryPublicKey(wallet);
  if (!walletPk) {
    return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
  }

  if (mint) {
    const mintPk = tryPublicKey(mint);
    if (!mintPk) {
      return NextResponse.json({ error: "Invalid mint address" }, { status: 400 });
    }

    try {
      // Un seul appel RPC (avant : deux à la suite), Token et Token-2022 compris
      const conn     = solanaConnection();
      const accounts = await conn.getParsedTokenAccountsByOwner(walletPk, { mint: mintPk }, "confirmed");
      let raw = 0n; let decimals = 6;
      for (const a of accounts.value) {
        const ta = (a.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string; decimals?: number } } } }).parsed?.info?.tokenAmount;
        raw += BigInt(ta?.amount ?? "0");
        if (typeof ta?.decimals === "number") decimals = ta.decimals;
      }
      return NextResponse.json(
        { raw: Number(raw), decimals, ui: Number(raw) / 10 ** decimals },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (e) {
      // Message générique : l'erreur du RPC peut contenir son adresse (et sa clé)
      console.error("[solana/balance]", e instanceof Error ? e.name : "error");
      return NextResponse.json({ error: "Failed to fetch token balance" }, { status: 500 });
    }
  }

  // Native SOL balance
  try {
    const conn     = solanaConnection();
    const lamports = await conn.getBalance(walletPk);
    return NextResponse.json(
      { lamports, sol: lamports / 1e9 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[solana/balance]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ error: "Failed to fetch balance" }, { status: 500 });
  }
}
