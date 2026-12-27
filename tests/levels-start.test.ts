import { describe, expect, it } from "vitest";
import { earnedOf } from "@/lib/earning-levels-server";

const W = "8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks";
/** Fausse base : rend les lignes données pour chaque table. */
function base(rows: Record<string, unknown[]>, launched = "2026-12-25T10:00:00Z") {
  return { from: (t: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "ilike", "is", "gt", "order", "limit", "in"]) q[k] = () => q;
    q.range = (a: number) => Promise.resolve({ data: a ? [] : rows[t] ?? [], error: null });
    q.maybeSingle = () => Promise.resolve({ data: t === "level_config" ? { launched_at: launched } : null, error: null });
    q.upsert = () => Promise.resolve({ error: null });
    q.then = (f: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(f);
    return q;
  } };
}
const fee = (id: string, usd: number, at: string) => ({ id, payout_amount: usd, created_at: at });

describe("départ des niveaux le 27 décembre 2026", () => {
  it("ne compte pas ce qui a été gagné avant", async () => {
    const e = await earnedOf(base({ mutuel_bets: [fee("a", 5000, "2026-12-26T22:59:59Z"), fee("b", 30, "2026-12-26T23:00:00Z")] }), W);
    expect(e).toMatchObject({ total: 30, markets: 30, before: 5000, level: 0, base: -1 });
  });
  it("tout le monde part de zéro", async () => {
    const e = await earnedOf(base({ mutuel_bets: [fee("a", 90_000, "2026-12-20T00:00:00Z")] }), W);
    expect(e).toMatchObject({ total: 0, level: -1, base: -1 });
  });
});
