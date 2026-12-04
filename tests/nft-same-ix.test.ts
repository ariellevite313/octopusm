import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { sameInstructions } from "@/lib/nft/market";

const LH = new PublicKey("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95");
const payer = Keypair.generate().publicKey, asset = Keypair.generate().publicKey, market = Keypair.generate().publicKey;
const base = () => new TransactionInstruction({ programId: SystemProgram.programId, keys: [{ pubkey: payer, isSigner: true, isWritable: true }, { pubkey: asset, isSigner: true, isWritable: true }], data: Buffer.from([1, 2, 3]) });
const tx = (...ixs: TransactionInstruction[]) => {
  const t = new Transaction({ feePayer: payer, blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1 }).add(...ixs);
  return Transaction.from(t.serialize({ requireAllSignatures: false, verifySignatures: false }));
};

describe("sameInstructions", () => {
  it("accepts a Lighthouse check added by the wallet, even on the new NFT", () => {
    const check = new TransactionInstruction({ programId: LH, keys: [{ pubkey: asset, isSigner: false, isWritable: false }], data: Buffer.from([4, 0]) });
    expect(sameInstructions(tx(base(), check), tx(base()))).toBe(true);
  });
  it("refuses a Lighthouse memory write paid by another signer", () => {
    const write = new TransactionInstruction({ programId: LH, keys: [{ pubkey: market, isSigner: true, isWritable: true }], data: Buffer.from([0, 0]) });
    expect(sameInstructions(tx(base(), write), tx(base()))).toBe(false);
  });
  it("refuses a changed instruction", () => {
    const other = new TransactionInstruction({ ...base(), data: Buffer.from([9]) });
    expect(sameInstructions(tx(other), tx(base()))).toBe(false);
  });
});
