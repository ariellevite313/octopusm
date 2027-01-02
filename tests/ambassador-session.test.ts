import { describe, expect, it } from "vitest";
import { AMBASSADOR_OPENS_AT, ambassadorSession } from "@/lib/ambassadors";

const opens = Date.parse(AMBASSADOR_OPENS_AT);
const day = 86_400_000;

describe("session des candidatures ambassadeur", () => {
  it("reste fermée avant le 2 janvier 2027, même avec une date limite dans le futur", () => {
    expect(ambassadorSession(new Date(opens + 9 * day).toISOString(), opens - 1).state).toBe("soon");
    expect(ambassadorSession(null, opens - day).state).toBe("soon");
  });
  it("s'ouvre toute seule le 2 janvier : l'ancienne date limite (30 novembre) ne compte plus", () => {
    expect(ambassadorSession("2026-11-30T22:59:00+00:00", opens)).toEqual({ state: "open", until: null });
    expect(ambassadorSession(null, opens).state).toBe("open");
  });
  it("suit la date limite choisie dans l'admin", () => {
    const u = opens + 5 * day;
    expect(ambassadorSession(new Date(u).toISOString(), u - 1)).toEqual({ state: "open", until: u });
    expect(ambassadorSession(new Date(u).toISOString(), u + 1).state).toBe("closed");
  });
  it("nouvel appel lancé depuis l'admin : suit sa propre date d'ouverture", () => {
    const o = opens + 90 * day, u = o + 14 * day;
    expect(ambassadorSession(new Date(u).toISOString(), o - 1, new Date(o).toISOString()).state).toBe("soon");
    expect(ambassadorSession(new Date(u).toISOString(), o + 1, new Date(o).toISOString())).toEqual({ state: "open", until: u });
    expect(ambassadorSession(new Date(u).toISOString(), u + 1, new Date(o).toISOString()).state).toBe("closed");
  });
});
