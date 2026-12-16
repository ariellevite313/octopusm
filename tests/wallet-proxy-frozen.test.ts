import { describe, it, expect } from "vitest";
import { normalizeSolanaProvider } from "@/lib/wallet/adapters";
describe("Solflare gelé", () => {
  it("ne lève pas d'erreur de Proxy", async () => {
    const pk = { toBase58: () => "abc" };
    const w = Object.freeze({ publicKey: pk, isSolflare: true, connect: async () => ({ publicKey: pk }), signMessage: async (m: Uint8Array) => m });
    const n = normalizeSolanaProvider(w as never) as never as { connect: () => Promise<{ publicKey: unknown }>; signMessage: (m: Uint8Array) => Promise<{ signature: Uint8Array }>; isSolflare: boolean };
    expect((await n.connect()).publicKey).toBe(pk);
    expect((await n.signMessage(new Uint8Array([1, 2]))).signature).toEqual(new Uint8Array([1, 2]));
    expect(n.isSolflare).toBe(true);
    expect("isSolflare" in n).toBe(true);
  });
});
