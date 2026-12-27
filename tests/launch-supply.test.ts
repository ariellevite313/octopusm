import { describe, expect, it } from "vitest";
import { DEFAULT_SUPPLY, parseSupplyConfigs, suppliesFor, supplyConfig, supplyLabel } from "@/lib/launch-supply";

const A = "2yXGgvJnUCK439LXvxbJXMiTsspQA1mF9Gx1ZiDBPx52";
describe("offres au lancement", () => {
  it("sans config : 1 milliard seulement", () => {
    for (const raw of [undefined, "", "abc", "null", "[]"]) expect(suppliesFor(parseSupplyConfigs(raw), "standard")).toEqual([DEFAULT_SUPPLY]);
  });
  it("une offre n'existe que pour les niveaux de frais configurés", () => {
    const c = parseSupplyConfigs(JSON.stringify({ 500000: { standard: A }, 1000000: { standard: A, low: A } }));
    expect(suppliesFor(c, "standard")).toEqual([500_000, 1_000_000, DEFAULT_SUPPLY]);
    expect(suppliesFor(c, "low")).toEqual([1_000_000, DEFAULT_SUPPLY]);
    expect(supplyConfig(c, 500_000, "low")).toBeNull();
    expect(supplyConfig(c, 1_000_000, "low")).toBe(A);
  });
  it("offre inconnue ou adresse invalide ignorée", () => {
    expect(suppliesFor(parseSupplyConfigs(JSON.stringify({ 777: { standard: A }, 500000: { standard: "0xabc" } })), "standard")).toEqual([DEFAULT_SUPPLY]);
  });
  it("libellés", () => expect([500_000, 5_000_000, 1e9].map(supplyLabel)).toEqual(["500K", "5M", "1B"]));
});
