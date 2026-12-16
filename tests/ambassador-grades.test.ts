import { describe, expect, it } from "vitest";
import { gradeFor, AMBASSADOR_GRADES } from "@/lib/ambassadors";
import { computeTradeRewards } from "@/lib/trade-rewards";

describe("grades ambassadeur", () => {
  it("commence à 30 % et monte jusqu'à 50 %", () => {
    expect(gradeFor(0).grade.pct).toBe(30);
    expect(gradeFor(49_999).grade.key).toBe("bronze");
    expect(gradeFor(50_000).grade.key).toBe("silver");
    expect(gradeFor(300_000).grade.pct).toBe(40);
    expect(gradeFor(1_000_000).grade.pct).toBe(45);
    expect(gradeFor(9e9)).toEqual({ grade: AMBASSADOR_GRADES[4], next: null });
    expect(gradeFor(NaN).grade.pct).toBe(30);
    expect(gradeFor(10).next?.key).toBe("silver");
  });
  it("la part versée suit le grade et ne dépasse jamais 50 % des frais", () => {
    expect(computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false, ambassadorShare: 0.4 }).referral).toBeCloseTo(1);
    expect(computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false, ambassadorShare: 0.9 }).referral).toBeCloseTo(1.25);
    expect(computeTradeRewards("arc", 1000, { hasReferrer: true, hasPost: false, ambassador: true }).referral).toBeCloseTo(0.75);
  });
});
