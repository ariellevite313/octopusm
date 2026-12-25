import { describe, expect, it } from "vitest";
import { spring, stepSpring } from "@/lib/ui/spring";

const play = (k: number, z: number, dt: number) => {
  const s = spring(0); s.to = 1; let max = 0, t = 0;
  for (; t < 5; t += dt) { if (stepSpring(s, dt, k, z)) break; max = Math.max(max, s.x); }
  return { s, max, t };
};
describe("ressort du menu et des boutons", () => {
  it("arrive exactement à sa place et s'arrête, à 60 images/s comme à 15", () => {
    for (const dt of [1 / 60, 1 / 15]) for (const [k, z] of [[230, 0.78], [240, 0.5], [210, 0.26], [420, 0.62]]) {
      const r = play(k, z, dt);
      expect(r.s.x).toBe(1); expect(r.t).toBeLessThan(2.5);
    }
  });
  it("le silicone rebondit, la lentille du menu à peine", () => {
    expect(play(210, 0.26, 1 / 60).max).toBeGreaterThan(1.3);
    expect(play(230, 0.78, 1 / 60).max).toBeLessThan(1.05);
  });
  it("une longue pause (onglet en arrière-plan) ne fait pas exploser le ressort", () => {
    const s = spring(0); s.to = 1; stepSpring(s, 30, 420, 0.62);
    expect(Math.abs(s.x)).toBeLessThan(2);
  });
});
