import { describe, it, expect } from "vitest";
import { rankProjects, projectReward, splitVoterShare, evaluateHealth, type ProjectMetrics } from "@/lib/hackathon/scoring";
import { lockReward, splitReward } from "@/lib/hackathon/rewards";

const P = (id: string, o: Partial<ProjectMetrics> = {}): ProjectMetrics => ({ id, holders: 0, volumeUsd: 0, votes: 0, graduated: true, healthy: true, excluded: false, ...o });

describe("rankProjects", () => {
  it("weights 10% holders, 60% volume, 30% votes against the leader", () => {
    const r = rankProjects([P("a", { holders: 100, volumeUsd: 100, votes: 100 }), P("b", { holders: 50, volumeUsd: 0, votes: 0 })]);
    expect(r[0].id).toBe("a"); expect(r[0].score).toBe(100);
    expect(r[1].score).toBe(5);
  });
  it("excluded projects are left out", () => {
    expect(rankProjects([P("a", { excluded: true, holders: 9 }), P("b")]).map((x) => x.id)).toEqual(["b"]);
  });
  it("breaks ties by volume then id, and numbers ranks from 1", () => {
    const r = rankProjects([P("b", { volumeUsd: 5 }), P("a", { volumeUsd: 5 })]);
    expect(r.map((x) => [x.id, x.rank])).toEqual([["a", 1], ["b", 2]]);
  });
  it("eligibility needs graduation and health", () => {
    const r = rankProjects([P("a", { graduated: false }), P("b", { healthy: false }), P("c")]);
    expect(r.find((x) => x.id === "c")!.eligible).toBe(true);
    expect(r.find((x) => x.id === "a")!.eligible).toBe(false);
    expect(r.find((x) => x.id === "b")!.eligible).toBe(false);
  });
});

describe("project reward", () => {
  it("is half of the platform fees on the volume", () => {
    expect(projectReward(1_000_000, 0.0068)).toBe(3400);
    expect(projectReward(100_000, 0.0025)).toBe(125);
  });
  it("is rounded down to the cent and never negative", () => {
    expect(projectReward(1679.03, 0.0068)).toBe(5.7);
    expect(projectReward(-50, 0.0068)).toBe(0);
  });
});

describe("splitReward", () => {
  it("team and voters add up exactly to the reward", () => {
    const r = splitReward(340, new Map([["w1", 1], ["w2", 1], ["w3", 1]]));
    expect(r.voters.w1).toBe(22.66);
    expect(Math.round((r.teamUsd + Object.values(r.voters).reduce((n, v) => n + v, 0)) * 100)).toBe(34000);
  });
  it("without votes the team keeps everything", () => expect(splitReward(50, new Map())).toEqual({ teamUsd: 50, voters: {} }));
});

describe("lockReward", () => {
  const good = { holders: 150, top10_pct: 20, biggest_pct: 3, bundle_pct: 0, volume_usd: 100_000, platform_rate: 0.0068, had_volume_7d: true, price_ratio: null, frozen_intact: true };
  const fake = (stats: object | null) => {
    const saved: Record<string, unknown>[] = [];
    return { saved, from: (t: string) => t === "hackathon_stats"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stats }) }) }) }
      : { upsert: (r: Record<string, unknown>, o: { ignoreDuplicates?: boolean }) => ({ select: async () => {
          if (o.ignoreDuplicates && saved.some((x) => x.project_id === r.project_id)) return { data: [], error: null };
          saved.push(r); return { data: [r], error: null };
        } }) } };
  };
  const p = { id: "p1", applicant: "team" };
  it("locks once, then never changes", async () => {
    const db = fake(good);
    expect(await lockReward(db, p, true, new Map([["v", 10]]))).toBe(true);
    expect(db.saved[0]).toMatchObject({ amount_usd: 340, team_usd: 272, voters: { v: 68 }, team_wallet: "team" });
    expect(await lockReward(db, p, true, new Map())).toBe(false);
    expect(db.saved).toHaveLength(1);
  });
  it("nothing before graduation, when unhealthy, or under 1 dollar", async () => {
    expect(await lockReward(fake(good), p, false, new Map())).toBe(false);
    expect(await lockReward(fake({ ...good, holders: 99 }), p, true, new Map())).toBe(false);
    expect(await lockReward(fake({ ...good, volume_usd: 100 }), p, true, new Map())).toBe(false);
    expect(await lockReward(fake(null), p, true, new Map())).toBe(false);
  });
});

describe("voter share", () => {
  it("gives 20% of the prize to voters, pro rata", () => {
    const out = splitVoterShare(5000, new Map([["w1", 75], ["w2", 25]]));
    expect(out.get("w1")).toBe(750); expect(out.get("w2")).toBe(250);
  });
  it("pays nobody when there are no votes", () => {
    expect(splitVoterShare(5000, new Map()).size).toBe(0);
  });
});

describe("evaluateHealth", () => {
  const ok = { holders: 300, top10Pct: 30, biggestPct: 3, bundlePct: 4, priceRatio: 0.8, hadVolume7d: true, frozenIntact: true };
  it("passes a healthy token", () => expect(evaluateHealth(ok).healthy).toBe(true));
  it("lists every failing reason", () => {
    const r = evaluateHealth({ ...ok, holders: 20, bundlePct: 11, frozenIntact: false });
    expect(r.healthy).toBe(false); expect(r.reasons).toEqual(["holders", "bundle", "frozen_tokens"]);
  });
  it("an unmeasured price does not fail the token", () => expect(evaluateHealth({ ...ok, priceRatio: null }).healthy).toBe(true));
});
