import { describe, it, expect } from "vitest";
import { feeLabels } from "@/lib/solana/config-fees";
import { feeTierOf, SOL_FEE_TIERS, tokenFees } from "@/lib/launch/fee-tiers";
import { SOL_PLATFORM_RATE } from "@/lib/trade-rewards";

describe("niveaux de frais Solana (affichage)", () => {
  it("niveau réduit : le créateur gagne 0,5 % et le trader paie 1,25 %", () => {
    expect(tokenFees("low", "2026-10-01").creator).toBe("0.5%");
    expect(SOL_FEE_TIERS.low.total).toBe("1.25%");
  });
  it("niveau standard ou valeur absente : 0,9 % pour le créateur, 2 % au total", () => {
    for (const v of ["standard", null, undefined, "", "weird"]) expect(tokenFees(v).creator).toBe("0.9%");
    expect(SOL_FEE_TIERS.standard.total).toBe("2%");
    // un token créé avant le changement garde ses frais
    expect(tokenFees("standard", "2026-12-20T10:00:00Z")).toEqual({ total: "2.5%", creator: "0.8%" });
    expect(tokenFees("standard", "2026-12-29T10:00:00Z")).toEqual({ total: "2%", creator: "0.9%" });
    expect(feeTierOf("low")).toBe("low");
    expect(feeTierOf("anything")).toBe("standard");
  });
  it("cohérent avec les taux de la plateforme utilisés pour les gains", () => {
    // réduit : la plateforme prend autant que le créateur (0,5 %) ; standard : elle prend plus que le niveau réduit
    expect(SOL_PLATFORM_RATE.low).toBe(0.005);
    expect(SOL_PLATFORM_RATE.standard).toBeGreaterThan(SOL_PLATFORM_RATE.low);
  });
});

describe("frais lus sur la config", () => {
  it("donne les frais du trader et le gain du créateur, sans jamais l'arrondir vers le haut", () => {
    expect(feeLabels(25_000_000, 40)).toEqual({ total: "2.5%", creator: "0.8%" });
    expect(feeLabels(20_000_000, 57)).toEqual({ total: "2%", creator: "0.9%" });
    expect(feeLabels(12_500_000, 50)).toEqual({ total: "1.25%", creator: "0.5%" });
    expect(feeLabels(0, 50)).toBeNull();
  });
});
