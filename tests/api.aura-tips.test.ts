/** Tip en $AURA : relu sur la chaîne avec le bon token, rangé dans aura_tips et jamais dans les totaux $WARREN. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./fake-db";
import { AURA_MINT } from "@/lib/aura";
import { WARREN_MINT } from "@/lib/warren";

const ME = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", TO = "7UMVHnmoyc98LdZxXCi2g6ogSiNEGT2ij7XKZpnaLjYU", SIG = "5".repeat(80);
const h = vi.hoisted(() => ({ db: null as unknown, tx: null as unknown }));
vi.mock("@/lib/social/session", () => ({ requireWallet: async () => ({ wallet: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" }) }));
vi.mock("@/lib/limit", () => ({ limited: async () => null }));
vi.mock("@/lib/rate-limit", () => ({ rateHit: async () => true }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => h.db }));
vi.mock("@/lib/solana/rpc", () => ({ solanaConnection: () => ({ getParsedTransaction: async () => h.tx }) }));
const { POST } = await import("../app/api/warren/tip/route");

const transfer = (mint: string, n: number, age = 5) => {
  const b = (owner: string, uiAmount: number) => ({ owner, mint, uiTokenAmount: { uiAmount } });
  return { blockTime: Date.now() / 1000 - age, meta: { err: null, preTokenBalances: [b(ME, 50_000)], postTokenBalances: [b(ME, 50_000 - n), b(TO, n)] } };
};
const call = (o: object = {}) => POST(new Request("https://omdot.fun/api/warren/tip", { method: "POST", body: JSON.stringify({ sig: SIG, to: TO, amount: 10_000, token: "AURA", ...o }) }));
let db: FakeDb;
beforeEach(() => { h.db = db = new FakeDb({}); h.tx = transfer(AURA_MINT!, 10_000); });

describe("tip $AURA", () => {
  it("est rangé dans aura_tips, avec sa notification", async () => {
    expect((await call()).status).toBe(200);
    expect(db.t.aura_tips).toMatchObject([{ sender: ME, recipient: TO, amount: 10_000 }]);
    expect(db.t.warren_tips ?? []).toHaveLength(0);
    expect(db.t.notifications[0].data).toMatchObject({ token: "AURA", amount: 10_000 });
  });
  it("refuse un transfert d'un autre token présenté comme $AURA, et l'inverse", async () => {
    h.tx = transfer(WARREN_MINT, 10_000);
    expect((await call()).status).toBe(400);
    h.tx = transfer(AURA_MINT!, 10_000);
    expect((await call({ token: "WARREN" })).status).toBe(400);
    expect((await call({ token: undefined })).status).toBe(400);
    expect([...(db.t.aura_tips ?? []), ...(db.t.warren_tips ?? [])]).toHaveLength(0);
  });
  it("refuse un token inconnu, un montant gonflé et une vieille transaction", async () => {
    expect((await call({ token: "FAKE" })).status).toBe(400);
    expect((await call({ amount: 20_000 })).status).toBe(400);
    h.tx = transfer(AURA_MINT!, 10_000, 3600);
    expect((await call()).status).toBe(400);
    expect(db.t.aura_tips ?? []).toHaveLength(0);
  });
  it("sans token, reste un tip $WARREN comme avant", async () => {
    h.tx = transfer(WARREN_MINT, 10_000);
    expect((await call({ token: undefined })).status).toBe(200);
    expect(db.t.warren_tips).toHaveLength(1);
  });
});
