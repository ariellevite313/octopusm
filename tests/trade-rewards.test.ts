import { describe, it, expect } from "vitest";
import { computeTradeRewards, SOL_PLATFORM_RATE, PLATFORM_FEE_RATE, REFERRER_SHARE_OF_FEE, POST_SHARE_OF_FEE } from "@/lib/trade-rewards";

describe("computeTradeRewards", () => {
  it("paie un pourcentage des frais de la plateforme", () => {
    const r = computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: true });
    expect(r.fee).toBeCloseTo(2.5);
    expect(r.referral).toBeCloseTo(0.25);
    expect(r.post).toBeCloseTo(0.025);
  });
  it("utilise le taux réel du token quand il est fourni, et ignore une valeur absurde", () => {
    expect(computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false }, 0.005).fee).toBeCloseTo(5);
    expect(computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false }, 0.5).fee).toBeCloseTo(2.5);
    expect(computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false }, NaN).fee).toBeCloseTo(2.5);
  });
  it("Solana : le taux dépend du niveau et les gains restent sous la part plateforme", () => {
    const std = computeTradeRewards("solana", 1000, { hasReferrer: true, hasPost: true }, SOL_PLATFORM_RATE.standard);
    const low = computeTradeRewards("solana", 1000, { hasReferrer: true, hasPost: true }, SOL_PLATFORM_RATE.low);
    expect(std.fee).toBeCloseTo(6.8);
    expect(low.fee).toBeCloseTo(5);
    expect(std.referral + std.post).toBeLessThan(std.fee);
    expect(low.referral + low.post).toBeLessThan(low.fee);
  });
  it("ne paie rien sans parrain ni post, ni sous le minimum", () => {
    expect(computeTradeRewards("solana", 1000, { hasReferrer: false, hasPost: false })).toMatchObject({ referral: 0, post: 0 });
    expect(computeTradeRewards("arc", 0.5, { hasReferrer: true, hasPost: true })).toEqual({ fee: 0, referral: 0, post: 0 });
    expect(computeTradeRewards("arc", NaN, { hasReferrer: true, hasPost: true }).referral).toBe(0);
  });
  it("les gains ne dépassent jamais les frais de la plateforme", () => {
    for (const chain of ["arc", "solana"] as const) {
      const r = computeTradeRewards(chain, 12345, { hasReferrer: true, hasPost: true });
      expect(r.referral + r.post).toBeLessThan(r.fee);
    }
    expect(REFERRER_SHARE_OF_FEE + POST_SHARE_OF_FEE).toBeLessThan(1);
    expect(PLATFORM_FEE_RATE.arc).toBeLessThanOrEqual(0.0025);
  });
});

describe("ambassador referral share", () => {
  it("pays 30% (starting grade) of the platform fee to an active ambassador, 10% otherwise", async () => {
    const { AMBASSADOR_SHARE_OF_FEE } = await import("@/lib/trade-rewards");
    const normal = computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false });
    const amb = computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false, ambassador: true });
    expect(AMBASSADOR_SHARE_OF_FEE).toBe(0.3);
    expect(amb.referral).toBeCloseTo(normal.referral * 3, 6);
    expect(amb.referral).toBeLessThan(amb.fee);
  });
});
