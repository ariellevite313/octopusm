import { describe, expect, it } from "vitest";
import { cleanFilters, countFilters, passes, whyNot } from "@/lib/terminal-filters";
import type { TerminalToken } from "@/lib/terminal";

const now = Date.parse("2026-12-03T12:00:00Z");
const tok = (o: Partial<TerminalToken> = {}): TerminalToken => ({
  mint: "M1", symbol: "DOGE", name: "Doge Moon", logo: null, price: 1, change24h: 10, volume24h: 50_000, mcap: 200_000, liquidity: 30_000,
  pool: "p", createdAt: "2026-12-03T11:00:00Z", dexId: "pump-fun", quote: "So11111111111111111111111111111111111111112",
  frames: { h24: { vol: 50_000, buys: 300, sells: 100, makers: 250 } },
  dex: { paid: true, boost: 0, website: null, socials: [{ type: "twitter", url: "https://x.com/dogemoon" }] }, ...o,
});

describe("terminal filters", () => {
  it("passes with no filter", () => expect(passes(tok(), {}, now)).toBe(true));
  it("keywords include and exclude", () => {
    expect(passes(tok(), { include: "moon, cat" }, now)).toBe(true);
    expect(whyNot(tok(), { include: "cat" }, now)).toBe("keywords");
    expect(whyNot(tok(), { exclude: "doge" }, now)).toBe("excluded keyword");
  });
  it("X handle, launchpad and quote", () => {
    expect(passes(tok(), { handles: "@dogemoon" }, now)).toBe(true);
    expect(passes(tok(), { handles: "other" }, now)).toBe(false);
    expect(passes(tok(), { pads: ["pumpswap"] }, now)).toBe(false);
    expect(passes(tok(), { quotes: ["SOL"] }, now)).toBe(true);
    expect(passes(tok(), { quotes: ["USDC"] }, now)).toBe(false);
  });
  it("ranges with units (K, minutes)", () => {
    expect(passes(tok(), { r: { mcap: { min: 100, max: 300 } } }, now)).toBe(true);
    expect(passes(tok(), { r: { liq: { min: 50 } } }, now)).toBe(false);
    expect(passes(tok(), { r: { age: { max: 30 } } }, now)).toBe(false);
    expect(passes(tok(), { r: { makers: { min: 200 }, buys: { min: 300 } } }, now)).toBe(true);
    expect(passes(tok({ frames: {} }), { r: { makers: { min: 1 } } }, now)).toBe(false);
  });
  it("socials", () => {
    expect(passes(tok(), { s: { x: true, paid: true } }, now)).toBe(true);
    expect(passes(tok(), { s: { site: true } }, now)).toBe(false);
  });
  it("cleans input and migrates old filters", () => {
    const f = cleanFilters({ include: "a", r: { mcap: { min: "x", max: 5 } }, s: { x: "yes", tg: true }, quotes: ["SOL", "BAD"], mcMin: 10_000, ageMaxH: 2 });
    expect(f).toEqual({ include: "a", quotes: ["SOL"], r: { mcap: { min: 10 }, age: { max: 120 } }, s: { tg: true } });
    expect(countFilters(f)).toBe(5);
  });
});

import { floorNow } from "@/lib/nft/rules";
describe("nft floor", () => {
  it("rises 10% per year, compounded", () => {
    const start = "2026-01-01T00:00:00Z";
    expect(floorNow({ floor_sol: 0.1, growth_pct: 10, floor_start: start }, Date.parse(start))).toBe(0.1);
    expect(floorNow({ floor_sol: 0.1, growth_pct: 10, floor_start: start }, Date.parse(start) + 2 * 365.25 * 86400_000)).toBeCloseTo(0.121, 6);
    expect(floorNow({ floor_sol: null, growth_pct: 10, floor_start: start })).toBeNull();
  });
});

describe("wallet tracking filters", () => {
  it("KOLs, smart money and top 10", () => {
    const t = { mint: "M", symbol: "A", name: "A", logo: null, price: 1, change24h: 0, volume24h: 1, mcap: 1, liquidity: 1, pool: "p", createdAt: null, track: { kols: 3, smart: 1, buyers: 50, top10: 22 } } as TerminalToken;
    expect(passes(t, { r: { kols: { min: 2 }, top10: { max: 30 } } })).toBe(true);
    expect(passes(t, { r: { smart: { min: 2 } } })).toBe(false);
    expect(passes({ ...t, track: undefined }, { r: { kols: { min: 1 } } })).toBe(false);
  });
});

describe("dev filters", () => {
  const base = { mint: "M", symbol: "A", name: "A", logo: null, price: 1, change24h: 0, volume24h: 1, mcap: 1, liquidity: 1, pool: "p", createdAt: null } as TerminalToken;
  it("dev holding, launched and migrated", () => {
    const t = { ...base, track: { kols: 0, smart: 0, buyers: 0, top10: null, devHold: 4, devLaunched: 10, devMigrated: 3 } };
    expect(passes(t, { r: { devHold: { max: 5 }, devLaunched: { max: 20 }, devMigratedPct: { min: 25 } } })).toBe(true);
    expect(passes(t, { r: { devMigratedPct: { min: 50 } } })).toBe(false);
    expect(passes(t, { s: { devHolding: true } })).toBe(true);
    expect(passes(t, { s: { devSold: true } })).toBe(false);
    expect(passes({ ...t, track: { ...t.track, devHold: 0 } }, { s: { devSold: true } })).toBe(true);
    expect(passes(base, { s: { devSold: true } })).toBe(false);
  });
});
