import { describe, it, expect } from "vitest";
import { boundedUsd } from "@/lib/hackathon/record";
import { swapDelta } from "@/lib/hackathon/swap-delta";

const MINT = "MintAaaa", ME = "Wallet1";
const tb = (mint: string, owner: string, v: string) => ({ mint, owner, uiTokenAmount: { uiAmountString: v, amount: "0" } });

describe("swapDelta", () => {
  it("detects a buy: SOL out (network fee excluded), tokens in", () => {
    const r = swapDelta({ wallet: ME, mint: MINT, feeLamports: 5000, preLamports: 2_000_000_000, postLamports: 1_000_000_000 - 5000,
      preTokens: [], postTokens: [tb(MINT, ME, "1500")] });
    expect(r).toEqual({ side: "buy", tokenAmount: 1500, solAmount: 1 });
  });
  it("detects a sell: tokens out, SOL in", () => {
    const r = swapDelta({ wallet: ME, mint: MINT, feeLamports: 5000, preLamports: 1_000_000_000, postLamports: 1_500_000_000 - 5000,
      preTokens: [tb(MINT, ME, "300")], postTokens: [tb(MINT, ME, "100")] });
    expect(r).toEqual({ side: "sell", tokenAmount: 200, solAmount: 0.5 });
  });
  it("counts wrapped SOL moved by the wallet", () => {
    const WSOL = "So11111111111111111111111111111111111111112";
    const r = swapDelta({ wallet: ME, mint: MINT, feeLamports: 0, preLamports: 1_000_000_000, postLamports: 1_000_000_000,
      preTokens: [tb(WSOL, ME, "2")], postTokens: [tb(WSOL, ME, "1.5"), tb(MINT, ME, "10")] });
    expect(r?.side).toBe("buy"); expect(r?.solAmount).toBeCloseTo(0.5);
  });
  it("ignores other wallets' balances and plain transfers", () => {
    expect(swapDelta({ wallet: ME, mint: MINT, feeLamports: 0, preLamports: 1, postLamports: 1, preTokens: [], postTokens: [tb(MINT, "other", "9")] })).toBeNull();
    // tokens received with no SOL spent = transfer, not a purchase
    expect(swapDelta({ wallet: ME, mint: MINT, feeLamports: 5000, preLamports: 1_000_000_000, postLamports: 1_000_000_000 - 5000, preTokens: [], postTokens: [tb(MINT, ME, "50")] })).toBeNull();
  });
  it("detects a purchase paid in USDC (the SOL that moves is only account rent)", () => {
    const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const r = swapDelta({ wallet: ME, mint: MINT, feeLamports: 5000, preLamports: 1_000_000_000, postLamports: 1_000_000_000 - 2_044_280,
      preTokens: [tb(USDC, ME, "30")], postTokens: [tb(USDC, ME, "5"), tb(MINT, ME, "800")] });
    expect(r).toEqual({ side: "buy", tokenAmount: 800, solAmount: 0, stableUsd: 25 });
  });
});

describe("boundedUsd", () => {
  it("a transfer hidden in the transaction does not inflate the votes", () => {
    expect(boundedUsd(5000, 100, 1)).toBeCloseTo(130);
    expect(boundedUsd(100, 100, 1)).toBe(100);
    expect(boundedUsd(100, 100, null)).toBe(100);
  });
});
