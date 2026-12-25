import { afterEach, describe, expect, it, vi } from "vitest";
import { ARC_USDC_ERC20, checkEvmInput, EVM_CHAINS, isEvmChain, isSwapChain, NATIVE, zeroX, zeroXParams } from "@/lib/swap/evm";
const T = "0x2f0F96Aa582627dca6D3b6AEa18466cCb2c3b542";
const input = (side: "buy" | "sell") => { const c = checkEvmInput({ chain: "arc", side, token: T, amount: "1000000000000000000", slippageBps: 100 }, "0x" + "1".repeat(40)); if (!c.ok) throw new Error(c.error); return c.v; };
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("Arc through 0x", () => {
  it("charges 0.3 % in native USDC, on buys and sells", () => {
    for (const s of ["buy", "sell"] as const) {
      const p = zeroXParams(input(s));
      expect([p.get("chainId"), p.get("swapFeeBps"), p.get("swapFeeToken")]).toEqual(["5042", "30", NATIVE]);
      expect(p.get(s === "buy" ? "sellToken" : "buyToken")).toBe(NATIVE);
      expect(p.get("swapFeeRecipient")).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
  });
  it("never mixes the 6-decimal USDC with the native one", () => {
    expect(checkEvmInput({ chain: "arc", side: "buy", token: ARC_USDC_ERC20, amount: "1" }, null).ok).toBe(false);
  });
  it("stays apart from the other EVM networks", () => {
    expect(isSwapChain("arc")).toBe(true); expect(isEvmChain("arc")).toBe(false); expect(Object.keys(EVM_CHAINS)).not.toContain("arc");
    expect(isSwapChain("toString")).toBe(false);
  });
  it("refuses an unknown swap contract", async () => {
    vi.stubEnv("ZEROX_API_KEY", "test");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ liquidityAvailable: true, buyAmount: "5", transaction: { to: "0x" + "9".repeat(40), data: "0x", value: "1" } })));
    await expect(zeroX(input("buy"), "quote")).rejects.toThrow(/Unexpected swap contract/);
  });
});
