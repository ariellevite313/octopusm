import { describe, expect, it } from "vitest";
import { groupStatuses } from "@/lib/statuses";

const row = (id: string, wallet: string, at: string) => ({ id, wallet, kind: "text" as const, media_url: null, body: id, bg: "#111111", created_at: at });
const profile = () => ({ name: null, username: null, avatar: null });

describe("groupStatuses", () => {
  it("puts me first, then unseen followed, unseen others, then seen", () => {
    const rows = [row("a1", "A", "2026-12-17T01:00:00Z"), row("b1", "B", "2026-12-17T02:00:00Z"), row("c1", "C", "2026-12-17T03:00:00Z"), row("m1", "ME", "2026-12-17T00:00:00Z"), row("d1", "D", "2026-12-17T04:00:00Z")];
    const g = groupStatuses(rows, { me: "ME", following: new Set(["A"]), seen: new Set(["d1"]), profile });
    expect(g.map((x) => x.wallet)).toEqual(["ME", "A", "C", "B", "D"]);
    expect(g[0].unseen).toBe(false);
  });
  it("orders a group's items oldest first and flags unseen", () => {
    const g = groupStatuses([row("x2", "X", "2026-12-17T05:00:00Z"), row("x1", "X", "2026-12-17T04:00:00Z")], { me: null, following: new Set(), seen: new Set(["x1"]), profile });
    expect(g[0].items.map((i) => i.id)).toEqual(["x1", "x2"]);
    expect(g[0].items.map((i) => i.seen)).toEqual([true, false]);
    expect(g[0].unseen).toBe(true);
  });
});
