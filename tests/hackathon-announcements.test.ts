import { describe, it, expect } from "vitest";
import { plannedAnnouncements, renderAnnouncement } from "@/lib/hackathon/announcements";

const at = (iso: string) => Date.parse(iso);
const tr = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => String(v[k])) : s);

describe("plannedAnnouncements (hackathon sans date de fin)", () => {
  it("rien avant le passage à la version ouverte", () => {
    expect(plannedAnnouncements(at("2027-01-01T12:00:00Z"), { topProject: "X" })).toEqual([]);
  });
  it("annonce une seule fois qu'il n'y a plus de date de fin, même des mois plus tard", () => {
    for (const d of ["2027-01-02T10:00:00Z", "2027-01-27T10:00:00Z", "2027-09-01T10:00:00Z"]) {
      expect(plannedAnnouncements(at(d), {}).map((x) => x.key)).toEqual(["no_end_date"]);
    }
  });
  it("un seul rappel par semaine, à partir du lundi", () => {
    const key = (d: string) => plannedAnnouncements(at(d), { topProject: "Aido", registered: 7 }).find((x) => x.series === "hackathon-daily")?.key;
    expect(key("2027-01-03T23:00:00Z")).toBeUndefined();
    expect(key("2027-01-04T00:30:00Z")).toBe("week_2027-01-04");
    expect(key("2027-01-10T23:30:00Z")).toBe("week_2027-01-04");
    expect(key("2027-01-11T00:30:00Z")).toBe("week_2027-01-11");
  });
  it("annonce chaque projet récompensé", () => {
    const p = plannedAnnouncements(at("2027-02-02T10:00:00Z"), { rewarded: [{ id: "a", name: "Aido", amountUsd: 340 }] }).find((x) => x.template === "reward")!;
    expect(p.key).toBe("reward_a");
    expect(renderAnnouncement(p.template, p.vars, tr).body).toBe("Aido graduated and earned 340.00 USDC.");
  });
  it("une ancienne annonce inconnue ne montre ni date de fin ni ancien montant", () => {
    for (const t of ["announce", "week_left", "ended", "daily", "tier"]) expect(renderAnnouncement(t, {}, tr).body).not.toMatch(/January|100,000|days/);
  });
});
