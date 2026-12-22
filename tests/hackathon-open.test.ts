/** Inscriptions ouvertes avant le début, et vérification du site tolérante aux protections anti-robots. */
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));
// La vérification passe par safeHttps (connexion revérifiée contre le DNS rebinding)
const safeHttps = vi.fn();
vi.mock("@/lib/mcp/fetch-image", () => ({ safeHttps: (...a: unknown[]) => safeHttps(...a) }));

import { applicationsOpen, hackathonPhase, HACKATHON } from "@/lib/hackathon/config";
import { siteIsReachable } from "@/lib/hackathon/apply";

describe("applicationsOpen", () => {
  it("ouvre jusqu'à 50 projets inscrits, ferme au 50e", () => {
    const now = Date.parse("2026-12-26T12:00:00Z");
    expect(applicationsOpen(0, now)).toBe(true);
    expect(applicationsOpen(HACKATHON.maxProjects - 1, now)).toBe(true);
    expect(applicationsOpen(HACKATHON.maxProjects, now)).toBe(false);
  });
  it("le 26 janvier compte dedans, puis c'est fini", () => {
    expect(hackathonPhase(Date.parse("2027-01-26T23:00:00Z"))).toBe("live");
    expect(hackathonPhase(Date.parse("2027-01-27T00:00:01Z"))).toBe("ended");
    expect(applicationsOpen(3, Date.parse("2027-01-27T00:00:01Z"))).toBe(false);
  });
});

describe("siteIsReachable", () => {
  afterEach(() => safeHttps.mockReset());
  const withStatus = (status: number) => safeHttps.mockImplementation(async () => ({ status, headers: {}, body: Buffer.alloc(0) }));

  it.each([200, 301, 302, 401, 403, 429, 503])("accepts a site answering %i (bot protection included)", async (s) => {
    withStatus(s);
    expect(await siteIsReachable("https://example.com")).toBe(true);
  });
  it.each([404, 410, 500, 502])("refuses %i", async (s) => {
    withStatus(s);
    expect(await siteIsReachable("https://example.com")).toBe(false);
  });
  it("accepts a slow site (network error after DNS)", async () => {
    safeHttps.mockImplementation(async () => { throw new Error("timeout"); });
    expect(await siteIsReachable("https://example.com")).toBe(true);
  });
  it("refuses http and raw IPs without calling the site", async () => {
    expect(await siteIsReachable("http://example.com")).toBe(false);
    expect(await siteIsReachable("https://8.8.8.8")).toBe(false);
    expect(safeHttps).not.toHaveBeenCalled();
  });
});
