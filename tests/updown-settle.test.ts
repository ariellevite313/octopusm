import { describe, it, expect } from "vitest";
import { settle, refundAll, type Bet } from "../supabase/functions/resolve-updown-markets/logic";

const b = (id: string, direction: "up" | "down", amount: number, status = "approved"): Bet => ({ id, wallet_address: id, direction, amount, status });
const sum = (l: { payout: number }[]) => l.reduce((n, x) => n + x.payout, 0);

describe("settle", () => {
  it("les gagnants se partagent le pool moins les frais", () => {
    const s = settle([b("1", "up", 10), b("2", "up", 30), b("3", "down", 60)], 101, 100, 5);
    expect(s).toMatchObject({ market: "resolved", outcome: "up" });
    expect(s.updates.find((u) => u.id === "1")).toEqual({ id: "1", status: "won", payout: 23.75 });
    expect(s.updates.find((u) => u.id === "3")).toEqual({ id: "3", status: "lost", payout: 0 });
    expect(sum(s.updates)).toBeCloseTo(95);
  });
  it("égalité : tout est rendu, mises en attente comprises", () => {
    const s = settle([b("1", "up", 10), b("2", "down", 5, "pending"), b("3", "down", 5, "rejected")], 100, 100, 5);
    expect(s.market).toBe("cancelled");
    expect(s.updates).toEqual([{ id: "1", status: "refunded", payout: 10 }, { id: "2", status: "refunded", payout: 5 }]);
  });
  it("un seul camp et il gagne : tout est rendu", () => {
    expect(settle([b("1", "up", 10), b("2", "up", 4)], 101, 100, 5)).toMatchObject({ market: "cancelled", updates: [{ payout: 10 }, { payout: 4 }] });
  });
  it("aucune mise : le round se ferme normalement", () => {
    expect(settle([], 99, 100, 5)).toEqual({ market: "resolved", outcome: "down", updates: [] });
  });
  it("reprise après une coupure : mêmes gains, rien n'est réglé deux fois", () => {
    const all = [b("1", "up", 10), b("2", "up", 30), b("3", "down", 60)];
    const full = settle(all, 101, 100, 5).updates;
    const half = settle([{ ...all[0], status: "won" }, all[1], all[2]], 101, 100, 5).updates;
    expect(half.map((u) => u.id)).toEqual(["2", "3"]);
    expect(half[0]).toEqual(full[1]);
  });
  it("jamais plus versé que misé", () => {
    for (let n = 2; n < 200; n++) {
      const bets = Array.from({ length: n }, (_, i) => b(String(i), i % 2 ? "up" : "down", 1 + ((i * 7919) % 1000) / 333));
      expect(sum(settle(bets, 2, 1, 0).updates)).toBeLessThanOrEqual(bets.reduce((t, x) => t + Number(x.amount), 0) + 1e-9);
    }
  });
  it("refundAll ignore les mises déjà réglées", () => { expect(refundAll([b("1", "up", 1, "won"), b("2", "up", 1, "refunded")])).toEqual([]); });
});
