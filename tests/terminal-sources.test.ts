import { afterEach, describe, expect, it, vi } from "vitest";
import { dexMarket } from "@/lib/dexscreener";
import { terminalList } from "@/lib/terminal";
import { stocksList } from "@/lib/terminal-stocks";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const pair = (a: string, sym: string, vol: number, liq = 50_000, created = Date.now()) => ({ chainId: "ink", pairAddress: `p${a}`, baseToken: { address: a, symbol: sym, name: sym }, priceUsd: "1", volume: { h24: vol }, liquidity: { usd: liq }, pairCreatedAt: created });

describe("listes du Terminal", () => {
  it("Ink : trouve les tokens par leurs paires, sans les stablecoins ni les pools vides", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(u.endsWith("0x0000000000000000000000000000000000000000")
      ? [pair("0xaa", "HKT", 10), pair("0xbb", "LOCKINK", 90), pair("0xcc", "USD₮0", 999), pair("0xdd", "VIDE", 5, 10)] : []))));
    expect((await dexMarket("volume", "ink")).map((t) => t.symbol)).toEqual(["LOCKINK", "HKT"]);
  });
  it("garde la dernière bonne liste quand GeckoTerminal refuse de répondre", async () => {
    vi.useFakeTimers({ now: Date.now() });
    const pool = { data: [{ attributes: { address: "p1" }, relationships: { base_token: { data: { id: "t1" } } } }], included: [{ id: "t1", attributes: { address: "0xabc", name: "Test", symbol: "TST" } }] };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(pool))));
    expect(await terminalList("trending", "", "polygon")).toHaveLength(1);
    vi.setSystemTime(Date.now() + 10 * 60_000);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    expect(await terminalList("trending", "", "polygon")).toHaveLength(1);
  });
  it("Stocks : une seule demande, seulement les actions échangées dans la liste, les autres par la recherche", async () => {
    const st = (id: string, symbol: string, name: string, usdPrice: number | null, tags = ["xstocks"], isVerified = true) => ({ id, symbol, name, usdPrice, tags, isVerified, liquidity: 1 });
    const f = vi.fn(async () => new Response(JSON.stringify([st("1", "TSLAx", "Tesla xStock", 300), st("2", "SHELx", "Shell xStock", null), st("3", "DOGE", "Doge", 1, ["meme"]), st("4", "NVDAx", "Faux", 1, ["xstocks"], false)])));
    vi.stubGlobal("fetch", f);
    expect((await stocksList("")).map((t) => t.symbol)).toEqual(["TSLAx"]);
    expect((await stocksList("shell")).map((t) => t.symbol)).toEqual(["SHELx"]);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
