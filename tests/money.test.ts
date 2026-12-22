/** L'argent des utilisateurs : validation des mises, remboursements, solde retirable. */
import { describe, it, expect, vi } from "vitest";
import { FakeDb } from "./fake-db";
import { approvePayment } from "@/lib/market/approve-payment";
import { walletBalances } from "@/lib/withdraw-balance";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/social/share-rewards", () => ({ distributePoolShare: async () => {}, distributePartnerShare: async () => {} }));
vi.mock("@/lib/v1/webhooks", () => ({ emitWebhook: async () => {} }));
const { resolvePool } = await import("@/lib/market/pool-resolve");

const pay = (o = {}) => ({ id: "p1", status: "pending", flow: "pool_prediction", market_id: "m1", selection_id: "a", user_wallet: "W", amount_usdc: 10, token: "usdc", tx_signature: "tx1", payment_reference: "ref1", ...o });
const pool = (status: string) => ({ id: "m1", status, options: [{ id: "a" }, { id: "b" }] });

describe("approvePayment", () => {
  it("crée la mise une seule fois, même avec deux validations en même temps", async () => {
    const p = pay(), db = new FakeDb({ payments: [p], mutuel_markets: [pool("active")], mutuel_bets: [] });
    const r = await Promise.all([approvePayment(db, { ...p }, "A"), approvePayment(db, { ...p }, "B")]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(db.t.mutuel_bets).toHaveLength(1);
    expect(db.rpcs).toHaveLength(1);
  });
  it("mise payée avant la fermeture : acceptée tant que le résultat n'est pas donné", async () => {
    const db = new FakeDb({ payments: [pay()], mutuel_markets: [pool("closed")], mutuel_bets: [] });
    expect(await approvePayment(db, pay(), "A")).toMatchObject({ ok: true, created: "pool" });
    expect(db.t.mutuel_bets[0].status).toBe("approved");
  });
  it.each(["resolved", "cancelled"])("pool %s : la mise est rendue, sans entrer dans le pool", async (st) => {
    const db = new FakeDb({ payments: [pay()], mutuel_markets: [pool(st)], mutuel_bets: [] });
    expect(await approvePayment(db, pay(), "A")).toMatchObject({ ok: true, refunded: true });
    expect(db.t.mutuel_bets[0]).toMatchObject({ status: "rejected", payout_amount: 10 });
    expect(db.rpcs).toHaveLength(0);
  });
  it("si la mise ne peut pas être créée, le paiement revient en attente", async () => {
    const db = new FakeDb({ payments: [pay()], mutuel_markets: [pool("active")], mutuel_bets: [] });
    db.fail["mutuel_bets:insert"] = "down";
    expect(await approvePayment(db, pay(), "A")).toMatchObject({ ok: false, status: 500 });
    expect(db.t.payments[0].status).toBe("pending");
  });
  it("prédiction validée après le résultat : elle reçoit ce résultat", async () => {
    const p = pay({ flow: "prediction" });
    const db = new FakeDb({ payments: [p], prediction_markets: [{ id: "m1", options: [{ id: "a", oddsMultiplier: 2 }], is_resolved: true, resolution_outcome_id: "a" }], prediction_history: [] });
    expect(await approvePayment(db, { ...p }, "A")).toMatchObject({ ok: true, created: "prediction" });
    expect(db.t.prediction_history[0]).toMatchObject({ resolution_outcome_id: "a", amount: 10 });
  });
  it("la référence d'un autre wallet ne bloque pas la mise", async () => {
    const p = pay({ flow: "prediction" });
    const db = new FakeDb({ payments: [p], prediction_markets: [{ id: "m1", options: [{ id: "a", oddsMultiplier: 2 }] }], prediction_history: [{ id: "h", payment_reference: "ref1", wallet_address: "OTHER" }] });
    expect(await approvePayment(db, { ...p }, "A")).toMatchObject({ created: "prediction" });
  });
});

describe("walletBalances", () => {
  const tables = () => ({
    prediction_history_with_status: [{ id: "1", wallet_address: "W", token: "usdc", net_reward: 20, result_status: "win" }, { id: "2", wallet_address: "W", token: "usdc", net_reward: 99, result_status: "lose" }],
    referral_commissions: [{ id: "1", referrer_wallet: "W", amount_usdc: 3, amount_clt: 0 }],
    updown_bets: [{ id: "1", wallet_address: "W", status: "refunded", payout: 5 }, { id: "2", wallet_address: "W", status: "refunded", payout: null }, { id: "3", wallet_address: "W", status: "lost", payout: 0 }],
    mutuel_bets: [{ id: "1", wallet_address: "W", token: "usdc", payout_amount: 100 }],
    withdrawal_requests: [{ id: "1", wallet_address: "W", token: "usdc", amount: 50, status: "paid" }, { id: "2", wallet_address: "W", token: "usdc", amount: 7, status: "rejected" }],
  });
  it("additionne gains, parrainage et mises rendues, moins les retraits", async () => {
    const b = await walletBalances(new FakeDb(tables()), "W");
    expect(b.usdc.available).toBeCloseTo(20 + 3 + 5 + 95 - 50);
    expect(b.clawdtrust.available).toBe(0);
  });
  it("compte les paiements rendus, et marche sans la table tant que la migration n'est pas passée", async () => {
    const t = { ...tables(), balance_refunds: [{ tx_id: "a", wallet_address: "W", token: "usdc", amount: 12 }] };
    expect((await walletBalances(new FakeDb(t), "W")).usdc.available).toBeCloseTo(85);
    const db = new FakeDb(tables());
    db.fail["balance_refunds:select"] = 'relation "balance_refunds" does not exist';
    expect((await walletBalances(db, "W")).usdc.available).toBeCloseTo(73);
    db.fail["balance_refunds:select"] = "timeout";
    await expect(walletBalances(db, "W")).rejects.toThrow("timeout");
  });
  it("une lecture en échec bloque le calcul au lieu de gonfler le solde", async () => {
    const db = new FakeDb(tables());
    db.fail["withdrawal_requests:select"] = "timeout";
    await expect(walletBalances(db, "W")).rejects.toThrow("timeout");
  });
  it("compte au-delà de 1 000 lignes", async () => {
    const t = tables();
    t.referral_commissions = Array.from({ length: 2500 }, (_, i) => ({ id: String(i).padStart(5, "0"), referrer_wallet: "W", amount_usdc: 1, amount_clt: 0 }));
    expect((await walletBalances(new FakeDb(t), "W")).usdc.referrals).toBe(2500);
  });
});

describe("resolvePool", () => {
  const bets = (l: [string, string, number][]) => l.map(([id, opt, amount]) => ({ id, market_id: "m1", option_id: opt, amount, token: "usdc", status: "approved", wallet_address: `w${id}` }));
  const db = (b: ReturnType<typeof bets>, creator: string | null = "C") => new FakeDb({ mutuel_markets: [{ ...pool("closed"), creator_wallet: creator }], mutuel_bets: b, referrals: [], referral_commissions: [] });
  const paid = (d: FakeDb) => d.t.mutuel_bets.reduce((n, b) => n + Number(b.payout_amount ?? 0), 0);
  it("ne verse jamais plus que ce qui a été misé, même avec 1 200 mises", async () => {
    const d = db(bets(Array.from({ length: 1200 }, (_, i) => [String(i).padStart(4, "0"), i % 3 ? "a" : "b", 1 + (i % 7) / 3])));
    const total = d.t.mutuel_bets.reduce((n, b) => n + Number(b.amount), 0);
    expect((await resolvePool(d, "m1", "a", "A")).status).toBe(200);
    expect(d.t.mutuel_bets.filter((b) => b.option_id === "a" && !(Number(b.payout_amount) > 0))).toHaveLength(0);
    expect(paid(d)).toBeLessThanOrEqual(total);
    expect(paid(d)).toBeGreaterThan(total * 0.9);
  });
  it("personne en face : tout est rendu", async () => {
    const d = db(bets([["1", "a", 10], ["2", "a", 5]]));
    expect((await resolvePool(d, "m1", "a", "A")).body.refund).toBe(true);
    expect(paid(d)).toBe(15);
  });
  it("deux résolutions en même temps : une seule passe", async () => {
    const d = db(bets([["1", "a", 10], ["2", "b", 10]]));
    const r = await Promise.all([resolvePool(d, "m1", "a", "A"), resolvePool(d, "m1", "b", "B")]);
    expect(r.filter((x) => x.status === 200)).toHaveLength(1);
    expect(paid(d)).toBeLessThanOrEqual(20);
  });
});
