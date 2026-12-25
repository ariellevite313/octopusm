import { describe, expect, it } from "vitest";
import { cardAmount, countValue } from "@/lib/ui/count";
import { tipKinds } from "@/lib/social/tip-kinds";

describe("solde de la carte de tip", () => {
  it("part de 0.01, fonce, puis finit doucement sur le montant exact", () => {
    expect(countValue(5045.37, 0)).toBe(0.01);
    expect(countValue(5045.37, 1)).toBe(5045.37);
    expect(countValue(1000, 1 / 3)).toBeGreaterThan(880);
    const last = countValue(1000, 1) - countValue(1000, 0.8), first = countValue(1000, 0.2) - countValue(1000, 0);
    expect(last).toBeLessThan(1); expect(first).toBeGreaterThan(600);
    for (let t = 0; t < 1; t += 0.05) expect(countValue(1000, t + 0.05)).toBeGreaterThanOrEqual(countValue(1000, t));
  });
  it("solde vide ou minuscule : pas d'animation trompeuse", () => {
    expect(countValue(0, 0)).toBe(0); expect(countValue(0.004, 0.3)).toBe(0.004); expect(cardAmount(0, true)).toBe("0");
  });
  it("tokens proposés selon la personne et l'endroit", () => {
    const sol = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
    expect(tipKinds(sol, true)).toEqual(["omero", "warren", "aura"]);
    expect(tipKinds(sol, false)).toEqual(["warren", "aura"]);
    expect(tipKinds("0x1111111111111111111111111111111111111111", true)).toEqual(["omero"]);
  });
});
