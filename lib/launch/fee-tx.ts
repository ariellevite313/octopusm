/** Transaction des frais de création seule (créateur vers la plateforme). Aucune adresse de token n'existe à ce stade. */
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { platformPubkey } from "@/lib/solana/dbc";
import { PLATFORM_FEE_SOL, SCHEDULED_FEE_SOL } from "./platform-fee";

export async function buildFeeTx(creatorWallet: string, isScheduled: boolean): Promise<string> {
  const creator = new PublicKey(creatorWallet);
  const lamports = Math.floor(PLATFORM_FEE_SOL * LAMPORTS_PER_SOL) + (isScheduled ? Math.floor(SCHEDULED_FEE_SOL * LAMPORTS_PER_SOL) : 0);
  const { blockhash } = await solanaConnection().getLatestBlockhash("confirmed");
  const tx = new Transaction({ recentBlockhash: blockhash, feePayer: creator })
    .add(SystemProgram.transfer({ fromPubkey: creator, toPubkey: platformPubkey(), lamports }));
  return Buffer.from(tx.serialize({ requireAllSignatures: false })).toString("base64");
}
