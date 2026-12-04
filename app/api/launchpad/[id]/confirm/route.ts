/**
 * POST /api/launchpad/[id]/confirm
 *
 * Called by the frontend after the user signed and submitted the DBC
 * pool creation transaction to the network.
 *
 * Body: { txSignature: string; walletAddress: string }
 *
 * This route:
 *  1. Verifies the transaction on-chain
 *  2. Updates the token status to "active" (or leaves "pending" if scheduled)
 *  3. Clears the stored vanity secret key (no longer needed)
 */
import { ensureLaunchFeePaid } from "@/lib/launch/fee-check";
import { NextResponse } from "next/server";
import { solanaConnection } from "@/lib/solana/rpc";
import { Connection, PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { verifyTransaction } from "@/lib/solana/verify-tx";
import { awardOcto, OMERO_PER_LAUNCH } from "@/lib/octo";
import { verifyTokenCreator } from "@/lib/launch/verify-creator";
import { emitWebhook } from "@/lib/v1/webhooks";

type RouteParams = { params: Promise<{ id: string }> };

/**
 * After the DBC createPool tx is confirmed, parse the transaction's account
 * list to find the newly-created pool PDA and return its address.
 *
 * Strategy:
 *  1. Fetch the confirmed transaction
 *  2. Find accounts whose preBalance was 0 and postBalance > 0 (newly created)
 *  3. Exclude the base mint and creator wallet (both already known)
 *  4. Test each candidate via DBC SDK getPool() — the real pool will return a valid state
 */
async function extractPoolAddress(
  txSig: string,
  mintAddress: string,
  creatorWallet: string,
): Promise<string | null> {
  try {
    const rpc = process.env.SOLANA_RPC_URL;
    if (!rpc) return null;

    const connection = solanaConnection();

    const txData = await connection.getTransaction(txSig, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    });

    if (!txData?.meta) return null;

    const msg = txData.transaction.message;

    // Works for both legacy (Message) and versioned (MessageV0) transactions
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawKeys: string[] = "getAccountKeys" in msg
      ? (msg as any).getAccountKeys().staticAccountKeys.map((k: PublicKey) => k.toBase58())
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      : (msg as any).accountKeys.map((k: any) => k.toBase58?.() ?? String(k));

    const preBalances  = txData.meta.preBalances;
    const postBalances = txData.meta.postBalances;
    const excluded     = new Set([mintAddress, creatorWallet]);

    // Newly-created rent-exempt accounts (not the mint, not the creator)
    const candidates = rawKeys.filter(
      (addr, i) => preBalances[i] === 0 && postBalances[i] > 0 && !excluded.has(addr),
    );

    if (candidates.length === 0) return null;

    // Identify the pool by probing each candidate with the DBC SDK
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sdk = await import("@meteora-ag/dynamic-bonding-curve-sdk");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const DynamicBondingCurveClient = (sdk as any).DynamicBondingCurveClient;
      const client = new DynamicBondingCurveClient(connection, "confirmed");

      for (const addr of candidates) {
        try {
          const poolState = await client.state.getPool(new PublicKey(addr));
          if (poolState) return addr;
        } catch { /* not a pool account — try next */ }
      }
    } catch { /* DBC SDK unavailable */ }

    return null;
  } catch {
    return null;
  }
}

export async function POST(req: Request, { params }: RouteParams) {
  const { id } = await params;

  try {
    const sess = await requireWallet();
    if ("error" in sess) return sess.error;
    const body = await req.json() as { txSignature?: string; walletAddress?: string };
    if (!body.txSignature)   return NextResponse.json({ error: "txSignature is required" }, { status: 400 });
    if (!body.walletAddress) return NextResponse.json({ error: "walletAddress is required" }, { status: 400 });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any;
    const { data: token } = await admin
      .from("launchpad_tokens")
      .select("status, creator_wallet, is_scheduled, scheduled_at, mint_address, stock_symbol, dbc_config_address")
      .eq("id", id)
      .maybeSingle();

    if (!token) {
      return NextResponse.json({ error: "Token not found" }, { status: 404 });
    }
    if ((token.creator_wallet as string) !== body.walletAddress || body.walletAddress !== sess.wallet) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    if ((token.status as string) !== "pending") {
      return NextResponse.json({ error: "Already confirmed" }, { status: 409 });
    }

    // Verify the transaction on-chain — distinguish confirmed / pending / failed
    let result = await verifyTransaction(body.txSignature);

    // If pending, retry once after a short delay (network propagation lag)
    if (result.state === "pending") {
      await new Promise(r => setTimeout(r, 4000));
      result = await verifyTransaction(body.txSignature);
    }

    // Transaction landed but reverted — do NOT mark token active, let user retry
    if (result.state === "failed") {
      console.error(`tx ${body.txSignature} failed on-chain for token ${id}:`, result.reason);
      return NextResponse.json(
        { error: `Transaction failed on-chain: ${result.reason}` },
        { status: 422 }
      );
    }

    const isConfirmed = result.state === "confirmed";
    if (!isConfirmed) {
      // TX still pending on-chain after 8s — do NOT accept optimistically.
      // Return a retriable error so the user can try again in a moment.
      // The token stays "pending" in DB; the blockhash is still valid ~52s.
      console.warn(`tx ${body.txSignature} not yet confirmed for token ${id} after retries`);
      return NextResponse.json(
        { error: "Transaction not yet confirmed. Please wait a few seconds and click Retry." },
        { status: 202 },
      );
    }

    // Scheduled tokens stay non-tradeable until scheduled_at
    const isScheduled = token.is_scheduled as boolean;
    const isTradeable = !isScheduled;
    const newStatus   = "active" as const;

    // Extract pool_address from the confirmed transaction before responding
    // Non-fatal: if extraction fails, pool_address stays null and can be fixed via admin
    let poolAddress: string | null = null;
    if (isConfirmed && token.mint_address) {
      poolAddress = await extractPoolAddress(
        body.txSignature,
        token.mint_address as string,
        body.walletAddress,
      );
    }

    // Repli : si la lecture de la transaction ne trouve pas le pool, on le cherche directement par sa mint.
    // Un pool existant pour CETTE mint, dont le créateur est le wallet de la session, prouve le lancement.
    if (!poolAddress && token.mint_address) {
      try {
        const rpc = process.env.SOLANA_RPC_URL;
        if (rpc) {
          const sdk = await import("@meteora-ag/dynamic-bonding-curve-sdk");
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const client = new (sdk as any).DynamicBondingCurveClient(solanaConnection(), "confirmed");
          const found = await client.state.getPoolByBaseMint(token.mint_address as string);
          if (found?.publicKey) poolAddress = found.publicKey.toBase58();
        }
      } catch (e) { console.warn("[confirm] getPoolByBaseMint failed:", e); }
      if (!poolAddress) console.warn(`[confirm] no pool found for token ${id} (mint ${token.mint_address}) tx ${body.txSignature}`);
    }

    // Read the creator from the DBC pool on-chain (never from the client).
    // "mismatch" = the pool was created by someone else: refuse to activate.
    const verdict = poolAddress
      ? await verifyTokenCreator({
          chain:          "solana",
          mint_address:   token.mint_address as string,
          pool_address:   poolAddress,
          creator_wallet: token.creator_wallet as string,
        })
      : "unverified";
    if (verdict === "mismatch") {
      console.error(`[confirm] creator mismatch for token ${id}`);
      return NextResponse.json({ error: "Creator does not match the on-chain pool" }, { status: 403 });
    }
    // Rien n'est activé ni récompensé sans preuve : la transaction doit avoir créé le pool de CE token,
    // et le créateur lu sur la chaîne doit être le wallet de la session.
    if (!poolAddress || verdict !== "ok") {
      return NextResponse.json(
        { error: "Could not find this token's pool in the transaction yet. Wait a few seconds and retry." },
        { status: 202 },
      );
    }

    // Pas de token actif (ni de récompense) sans frais de création payés, vérifiés sur la chaîne
    if (!(await ensureLaunchFeePaid(admin, id))) {
      return NextResponse.json({ error: "Launch fee not found on-chain. Pay the launch fee to go live." }, { status: 402 });
    }

    const { data: flipped } = await admin
      .from("launchpad_tokens")
      .update({
        creator_verified:    verdict === "ok",
        creator_verified_at: verdict === "ok" ? new Date().toISOString() : null,
        status:       newStatus,
        is_tradeable: isTradeable,
        // Clear cached transaction so prepare-tx builds a fresh one if user re-launches
        tx_base64:      null,
        tx_prepared_at: null,
        // Only clear secrets if tx is confirmed on-chain; keep them for retry otherwise
        ...(isConfirmed ? { vanity_secret_key: null } : {}),
        // xStock: clear the ephemeral config keypair — no longer needed after pool creation
        ...(isConfirmed && token.stock_symbol ? { dbc_config_secret: null } : {}),
        // Store pool_address if we could extract it from the tx
        ...(poolAddress ? { pool_address: poolAddress } : {}),
      })
      .eq("id", id)
      .eq("status", "pending") // une seule confirmation gagne (pas de double récompense en parallèle)
      .select("id");
    if (!flipped?.length) return NextResponse.json({ error: "Already confirmed" }, { status: 409 });
    void emitWebhook("token.launched", { token_id: id, chain: "solana", mint: token.mint_address ?? null, pool: poolAddress ?? null, name: token.name ?? null, ticker: token.ticker ?? null, creator: body.walletAddress, url: `https://omdot.fun/terminal?mint=${token.mint_address ?? ""}` });
    // La clé privée du token ne sert plus : on l'efface aussi de la réserve vanity
    try { await admin.rpc("clear_vanity_secret", { p_token_id: id }); } catch { /* non bloquant */ }

    // Award 500 Omero to the creator — fire-and-forget, never blocks the response
    awardOcto(body.walletAddress, OMERO_PER_LAUNCH, "launch").catch((e) =>
      console.warn("[confirm] awardOcto failed (non-fatal):", e),
    );

    return NextResponse.json({
      ok:          true,
      status:      newStatus,
      isTradeable,
      scheduledAt: isScheduled ? (token.scheduled_at as string) : null,
      poolAddress,
      omeroAwarded: OMERO_PER_LAUNCH,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("confirm error:", err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
