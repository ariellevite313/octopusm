import { describe, expect, it } from "vitest";
import { ensureAccount, ensureNetwork, type Eth } from "@/lib/wallet/evm-network";
import { EVM_CHAINS } from "@/lib/swap/evm";
const INK = EVM_CHAINS.ink, BASE = EVM_CHAINS.base;
/** Faux wallet : réseaux connus, réseau courant, comportements réels des wallets */
function wallet(o: { at?: number; known?: number[]; code?: unknown; addSelects?: boolean; lies?: boolean; refuse?: boolean; phantom?: boolean }) {
  let at = o.at ?? 1; const known = new Set(o.known ?? [1]); const calls: string[] = [];
  const eth: Eth = { isPhantom: o.phantom, request: async ({ method, params }) => {
    calls.push(method);
    const id = Number((params?.[0] as { chainId?: string })?.chainId);
    if (method === "eth_chainId") return `0x${at.toString(16)}`;
    if (method === "wallet_switchEthereumChain") {
      if (o.refuse) throw { code: 4001, message: "User rejected the request." };
      if (!known.has(id)) throw o.code ?? { code: 4902, message: "Unrecognized chain ID" };
      if (!o.lies) at = id; return null;
    }
    if (method === "wallet_addEthereumChain") { known.add(id); if (o.addSelects) at = id; return null; }
  } };
  return { eth, calls, at: () => at };
}
describe("EVM wallets", () => {
  it("MetaMask: adds Ink when it does not know it, and ends on Ink", async () => {
    for (const w of [wallet({ addSelects: true }), wallet({}), wallet({ code: { code: -32603, message: "x", data: { originalError: { code: 4902 } } } }), wallet({ code: { message: 'Unrecognized chain ID "0xdef1"' } })]) {
      await ensureNetwork(w.eth, INK, 1); expect(w.at()).toBe(57073);
    }
  });
  it("does not ask anything when the wallet is already there", async () => {
    const w = wallet({ at: 57073 }); await ensureNetwork(w.eth, INK, 1); expect(w.calls).toEqual(["eth_chainId"]);
  });
  it("never goes on when the wallet stayed on another network or the person refused", async () => {
    await expect(ensureNetwork(wallet({ known: [1, 8453], lies: true }).eth, BASE, 1)).rejects.toThrow(/not on/);
    const r = wallet({ refuse: true }); await expect(ensureNetwork(r.eth, BASE, 1)).rejects.toMatchObject({ code: 4001 }); expect(r.calls).not.toContain("wallet_addEthereumChain");
  });
  it("Phantom: works on Base, says clearly that Ink is not supported", async () => {
    const b = wallet({ phantom: true, known: [1, 8453] }); await ensureNetwork(b.eth, BASE, 1); expect(b.at()).toBe(8453);
    const i = wallet({ phantom: true }); await expect(ensureNetwork(i.eth, INK, 1)).rejects.toThrow(/Phantom does not support/); expect(i.calls).toEqual(["eth_chainId"]);
  });
  it("refuses to sign with another account", async () => {
    const A = "0x00000000000000000000000000000000000000aA", B = "0x00000000000000000000000000000000000000bB";
    const eth = (a: string[]): Eth => ({ request: async () => a });
    await expect(ensureAccount(eth([A.toLowerCase()]), A)).resolves.toBeUndefined();
    await expect(ensureAccount(eth([B]), A)).rejects.toThrow(/Select the account/);
  });
});
