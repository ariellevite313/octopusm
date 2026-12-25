/** Ambassadeurs : gains sur les achats des filleuls, grade au-delà de 1 000 achats, et perte des avantages quand on les retire. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./fake-db";

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/moderation", () => ({ isBanned: async () => false }));
vi.mock("@/lib/octo", () => ({ awardOcto: async () => {} }));
vi.mock("@/lib/referrals/notify-gain", () => ({ notifyReferralGain: async () => {} }));
vi.mock("@/lib/swap/chill-server", () => ({ holderLevel: async () => -1 }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => h.db }));

vi.mock("@/lib/auth/require-admin", () => ({ requireAdminApi: async () => null }));
vi.mock("@/lib/handles", () => ({ resolveProfileParam: async (w: string) => w }));
vi.mock("@/lib/profiles", () => ({ getProfiles: async () => new Map() }));
const { awardTradeRewards, referredVolume } = await import("@/lib/trade-rewards");
const { claimRows } = await import("@/lib/supabase/claim-rows");

const AMB = "7UMVHnmoyc98LdZxXCi2g6ogSiNEGT2ij7XKZpnaLjYU", FRIEND = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
let db: FakeDb;
beforeEach(() => {
  h.db = db = new FakeDb({ referrals: [{ referrer_wallet: AMB, referred_wallet: FRIEND }], ambassadors: [{ wallet: AMB, active: true }], trade_rewards: [] });
  db.rpc = ((fn: string, args: unknown) => { db.rpcs.push({ fn, args }); return Promise.resolve({ data: true, error: null }); }) as never;
});
// Swap du Terminal : 1 000 $ échangés, 3 $ de frais encaissés par OM, token hors launchpad
const buy = (txId: string) => awardTradeRewards(db, { chain: "solana", tokenId: null, txId, trader: FRIEND, volumeUsd: 1000, tsMs: Date.now(), feeRate: 0.003 });

describe("ambassadeurs", () => {
  it("un achat du Terminal rapporte 30 % des frais à l'ambassadeur", async () => {
    expect((await buy("a")).referral).toBeCloseTo(0.9, 5);
    expect(db.rpcs[0].args).toMatchObject({ p_kind: "referral", p_beneficiary: AMB, p_token: null, p_volume: 1000 });
  });
  it("retiré : retombe à 10 % dès l'achat suivant, remis : retrouve sa part", async () => {
    db.t.ambassadors[0].active = false;
    expect((await buy("b")).referral).toBeCloseTo(0.3, 5);
    db.t.ambassadors[0].active = true;
    expect((await buy("c")).referral).toBeCloseTo(0.9, 5);
  });
  it("le grade compte tous les achats, même au-delà de 1 000 lignes", async () => {
    db.t.trade_rewards = Array.from({ length: 2600 }, (_, i) => ({ id: String(i).padStart(6, "0"), kind: "referral", beneficiary: AMB, volume_usd: 100 }));
    expect(await referredVolume(db, AMB)).toBe(260_000);
    expect((await buy("d")).referral).toBeCloseTo(1.2, 5); // Gold : 40 %
  });
  it("réserve 450 gains par lots de 100, sans en prendre un déjà pris", async () => {
    db.t.trade_rewards = Array.from({ length: 450 }, (_, i) => ({ id: `r${i}`, payout_status: i === 7 ? "sending" : null }));
    const ids = db.t.trade_rewards.map((r) => String(r.id));
    expect(await claimRows(db, "trade_rewards", ids, { payout_status: "sending" }, (q) => q.is("payout_status", null))).toBe(449);
  });
});

describe("retrait par l'admin", () => {
  const post = async (wallet: string) => {
    const { POST } = await import("../app/api/admin/ambassadors/route");
    return POST(new Request("https://omdot.fun/api/admin/ambassadors", { method: "POST", body: JSON.stringify({ wallet, action: "remove" }) }));
  };
  it("coupe l'avantage, et le dit si ce wallet n'est pas ambassadeur", async () => {
    expect((await post(AMB)).status).toBe(200);
    expect(db.t.ambassadors[0].active).toBe(false);
    expect((await buy("e")).referral).toBeCloseTo(0.3, 5);
    expect((await post(FRIEND)).status).toBe(404);
  });
});
