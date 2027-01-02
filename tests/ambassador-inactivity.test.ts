/** Règle des 2 mois : avertissement 14 jours avant, puis fin de l'avantage. Jamais de retrait sans avertissement ni sur une erreur de lecture. */
import { describe, expect, it } from "vitest";
import { checkInactiveAmbassadors, inactiveOn } from "@/lib/ambassador-inactivity";
import { FakeDb } from "./fake-db";

const W = "7UMVHnmoyc98LdZxXCi2g6ogSiNEGT2ij7XKZpnaLjYU", DAY = 86_400_000;
const at = (s: string) => Date.parse(s);
const make = (refs: string[] = [], warned: string | null = null) => new FakeDb({
  ambassadors: [{ wallet: W, active: true, approved_at: "2026-12-05T12:00:00Z", warned_at: warned }], ambassador_applications: [{ wallet: W, status: "approved" }],
  referrals: refs.map((created_at) => ({ referrer_wallet: W, referred_wallet: "x" + created_at, created_at })), notifications: [],
});

describe("ambassadeur sans nouvelle personne", () => {
  it("compte 2 mois depuis la dernière personne, ou depuis la nomination", () => {
    expect(new Date(inactiveOn("2026-12-05T12:00:00Z", null)).toISOString()).toBe("2027-02-05T12:00:00.000Z");
    expect(new Date(inactiveOn("2026-12-05T12:00:00Z", "2027-01-20T00:00:00Z")).toISOString()).toBe("2027-03-20T00:00:00.000Z");
    expect(new Date(inactiveOn("2026-12-31T00:00:00Z", null)).toISOString().slice(0, 10)).toBe("2027-02-28");
  });
  it("ne fait rien tant que la date est loin", async () => {
    expect(await checkInactiveAmbassadors(make(), at("2027-01-10T00:00:00Z"))).toEqual({ warned: [], ended: [] });
  });
  it("avertit une seule fois, puis arrête l'avantage et libère la place", async () => {
    const db = make();
    expect((await checkInactiveAmbassadors(db, at("2027-01-23T00:00:00Z"))).warned).toEqual([W]);
    expect(await checkInactiveAmbassadors(db, at("2027-01-24T00:00:00Z"))).toEqual({ warned: [], ended: [] });
    expect((await checkInactiveAmbassadors(db, at("2027-02-07T00:00:00Z"))).ended).toEqual([W]);
    expect(db.t.ambassadors[0].active).toBe(false);
    expect(db.t.ambassador_applications[0].status).toBe("rejected");
    expect(db.t.notifications.map((n) => (n.data as { state: string }).state)).toEqual(["warning", "ended"]);
  });
  it("une nouvelle personne après l'avertissement : il garde son statut", async () => {
    const db = make([], "2027-01-23T00:00:00Z");
    db.t.referrals.push({ referrer_wallet: W, referred_wallet: "y", created_at: "2027-01-30T00:00:00Z" });
    expect(await checkInactiveAmbassadors(db, at("2027-02-10T00:00:00Z"))).toEqual({ warned: [], ended: [] });
    expect(db.t.ambassadors[0].active).toBe(true);
  });
  it("date déjà passée sans avertissement : 14 jours lui sont laissés", async () => {
    const db = make(), t = at("2027-05-01T00:00:00Z");
    expect((await checkInactiveAmbassadors(db, t)).warned).toEqual([W]);
    expect((await checkInactiveAmbassadors(db, t + 13 * DAY)).ended).toEqual([]);
    expect((await checkInactiveAmbassadors(db, t + 14 * DAY)).ended).toEqual([W]);
  });
  it("erreur de lecture : personne n'est retiré", async () => {
    const db = make([], "2027-01-23T00:00:00Z"); db.fail["referrals:select"] = "down";
    await expect(checkInactiveAmbassadors(db, at("2027-03-01T00:00:00Z"))).rejects.toThrow();
    expect(db.t.ambassadors[0].active).toBe(true);
  });
  it("permanent : jamais averti, jamais retiré", async () => {
    const db = make(); db.t.ambassadors[0].permanent = true;
    for (const d of ["2027-02-01", "2027-06-01", "2029-01-01"]) expect(await checkInactiveAmbassadors(db, at(`${d}T00:00:00Z`))).toEqual({ warned: [], ended: [] });
    expect(db.t.ambassadors[0].active).toBe(true);
  });
});
