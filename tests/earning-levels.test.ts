import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { EARNING_LEVELS, LAST_LEVEL, LEGEND_VALUE, levelFor, shareOf, totalPct } from "@/lib/earning-levels";
import { claimedQuote } from "@/lib/claim-proof";
import { isDirectReferral } from "@/lib/earning-levels-server";
const DBC = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN", POOL = "So11111111111111111111111111111111111111112";
const event = (pool: string, base: bigint, quote: bigint, disc = [154, 228, 215, 202, 133, 155, 214, 138]) => {
  const b = Buffer.alloc(64); Buffer.from([228, 69, 165, 46, 81, 203, 154, 29, ...disc]).copy(b); new PublicKey(pool).toBuffer().copy(b, 16); b.writeBigUInt64LE(base, 48); b.writeBigUInt64LE(quote, 56); return b;
};
describe("earning levels", () => {
  it("never give more than 5 % of the earnings, all bonuses added", () => {
    let sum = 0;
    EARNING_LEVELS.forEach((l, i) => { sum += i === LAST_LEVEL ? LEGEND_VALUE[1] : l.reward; expect(sum / l.min, l.name).toBeLessThanOrEqual(0.05); expect(totalPct(i)).toBeLessThanOrEqual(5); });
  });
  it("use the same numbers as the database", () => {
    const sql = fs.readFileSync("supabase/migrations/20270156_earning_levels.sql", "utf8");
    const arr = (n: string) => sql.match(new RegExp(`${n}\\s+constant numeric\\[\\] := array\\[([^\\]]+)\\]`))![1].split(",").map(Number);
    expect(arr("mins")).toEqual(EARNING_LEVELS.map((l) => l.min)); expect(arr("rewards")).toEqual(EARNING_LEVELS.map((l) => l.reward));
  });
  it("go up one by one", () => {
    expect([0, 19.99, 20, 149, 150, 34_000, 1e9, NaN].map(levelFor)).toEqual([-1, -1, 0, 0, 1, 6, 15, -1]);
    expect([shareOf(-1), shareOf(0), shareOf(15)]).toEqual([10, 10, 30]);
    EARNING_LEVELS.forEach((l, i) => { if (i) { expect(l.min).toBeGreaterThan(EARNING_LEVELS[i - 1].min); expect(l.share).toBeGreaterThanOrEqual(EARNING_LEVELS[i - 1].share); } });
  });
  it("read the claimed amount from the Meteora event only", () => {
    const other = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    expect(claimedQuote([{ program: DBC, data: event(POOL, 7n, 1_500_000_000n) }], POOL)).toBe(1_500_000_000n);
    expect(claimedQuote([{ program: DBC, data: event(other, 0n, 9n) }], POOL)).toBe(0n);           // autre token
    expect(claimedQuote([{ program: other, data: event(POOL, 0n, 9n) }], POOL)).toBe(0n);         // faux programme
    expect(claimedQuote([{ program: DBC, data: event(POOL, 0n, 9n, [1, 2, 3, 4, 5, 6, 7, 8]) }], POOL)).toBe(0n); // vente, autre événement
  });
  it("count direct referrals only", () => {
    expect(["trade:referral:abc", POOL, "0x" + "a".repeat(40)].every(isDirectReferral)).toBe(true);
    expect(["trade:cashback:abc", "trade:post:abc", "share:1", "partner:1", "", null].some(isDirectReferral)).toBe(false);
  });
});
