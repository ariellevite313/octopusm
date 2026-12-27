import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { GIFT_ODDS, ODDS, PACKS, giftFor, packOf, rarityFor, rewardOf } from "@/lib/packs";

describe("packs", () => {
  it("draw every rarity with the shown chances", () => {
    expect(ODDS.reduce((a, o) => a + o.chance, 0)).toBeCloseTo(1);
    expect([0, 699_999, 700_000, 919_999, 920_000, 989_999, 990_000, 999_999].map(rarityFor)).toEqual(["common", "common", "rare", "rare", "epic", "epic", "legendary", "legendary"]);
  });
  it("give a known pack at each level, with chances adding up to 100", () => {
    expect(GIFT_ODDS.reduce((a, [, c]) => a + c, 0)).toBe(100);
    expect([0, 39, 40, 64, 65, 82, 91, 92, 97, 98, 99].map(giftFor)).toEqual(["starter", "starter", "rookie", "rookie", "elite", "master", "master", "gold", "gold", "legendary", "legendary"]);
    GIFT_ODDS.forEach(([id]) => expect(packOf(id)).not.toBeNull());
    const sql = fs.readFileSync("supabase/migrations/20270162_level_packs.sql", "utf8");
    PACKS.forEach((p) => expect(sql).toContain(`'${p.id}'`));
  });
  it("have a 3D picture for every card, with its reward printed on it", () => {
    for (const p of PACKS) for (const o of ODDS) {
      expect(rewardOf(p, o.rarity)).toBeGreaterThan(0);
      for (const f of [`c-${p.color}-${o.rarity}`, `plate-${p.color}-${o.rarity}`]) expect(fs.existsSync(`public/packs/3d/${f}.webp`), f).toBe(true);
    }
  });
});
