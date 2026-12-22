/**
 * Moteur de swap OM (Solana) : itinéraire Jupiter (/swap/v2/build), transaction montée par notre serveur,
 * signée uniquement par le portefeuille de l'utilisateur.
 *
 * Frais OM : 0,3 % sur les tokens qui ne sont pas lancés sur OM (les tokens OM gardent les frais de leur pool).
 * Les frais sont pris dans l'instruction de swap de Jupiter, en SOL (wSOL) ou en USDC, vers le portefeuille
 * de la plateforme. Une paire doit donc avoir SOL ou USDC d'un côté.
 */
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

import { SLIPPAGE_MAX_BPS, SLIPPAGE_MIN_BPS, feeMintFor } from "@/lib/swap/mints";
export * from "@/lib/swap/mints";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

export const isMint = (s: unknown): s is string => {
  if (typeof s !== "string" || s.length < 32 || s.length > 44) return false;
  try { new PublicKey(s); return true; } catch { return false; }
};

export function ataOf(owner: PublicKey, mint: PublicKey, program = TOKEN_PROGRAM): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), program.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
}

/** Crée le compte de frais s'il n'existe pas (sans effet sinon). Payé par l'utilisateur la toute première fois seulement. */
export function createAtaIdempotent(payer: PublicKey, owner: PublicKey, mint: PublicKey, program = TOKEN_PROGRAM): TransactionInstruction {
  const ata = ataOf(owner, mint, program);
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: program, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  });
}

/** priority : frais de priorité choisis dans le Terminal (auto = ceux de Jupiter) */
export type SwapPriority = "auto" | "fast" | "turbo";
export type SwapInput = { inputMint: string; outputMint: string; amount: string; slippageBps: number; priority?: SwapPriority; mev?: boolean };

/** Protection anti-MEV : petit pourboire Jito (0,00001 SOL) et envoi direct au block engine de Jito, hors du circuit public */
export const JITO_TIP_LAMPORTS = 10_000;
export const JITO_TIP_ACCOUNTS = [
  "96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5", "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe", "Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY", "ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49",
  "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh", "ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt", "DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL", "3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT",
];

/** Contrôle des paramètres envoyés par le navigateur. */
export function checkSwapInput(b: Record<string, unknown>): { ok: true; v: SwapInput } | { ok: false; error: string } {
  const inputMint = String(b.inputMint ?? ""), outputMint = String(b.outputMint ?? "");
  if (!isMint(inputMint) || !isMint(outputMint)) return { ok: false, error: "Invalid token" };
  if (inputMint === outputMint) return { ok: false, error: "Pick two different tokens" };
  if (!feeMintFor(inputMint, outputMint)) return { ok: false, error: "One side must be SOL, USDC, USDT or WARREN" };
  const amount = String(b.amount ?? "");
  if (!/^[1-9]\d{0,19}$/.test(amount)) return { ok: false, error: "Invalid amount" };
  const slip = Number(b.slippageBps ?? 100);
  if (!Number.isInteger(slip) || slip < SLIPPAGE_MIN_BPS || slip > SLIPPAGE_MAX_BPS) return { ok: false, error: "Slippage must be between 0.1% and 20%" };
  const priority: SwapPriority = b.priority === "fast" || b.priority === "turbo" ? b.priority : "auto";
  return { ok: true, v: { inputMint, outputMint, amount, slippageBps: slip, priority, mev: b.mev === true } };
}
