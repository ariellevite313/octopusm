/** Hackathon ouvert sans fin, et vérification du site tolérante aux protections anti-robots. */
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));
// La vérification passe par safeHttps (connexion revérifiée contre le DNS rebinding)
const safeHttps = vi.fn();
vi.mock("@/lib/mcp/fetch-image", () => ({ safeHttps: (...a: unknown[]) => safeHttps(...a) }));

import { hackathonPhase, HACKATHON_WINDOW } from "@/lib/hackathon/config";
import { siteIsReachable } from "@/lib/hackathon/apply";

describe("hackathon sans date de fin", () => {
  it("reste ouvert après le 26 janvier et des années plus tard", () => {
    for (const d of ["2026-12-26T12:00:00Z", "2027-01-27T00:00:01Z", "2030-06-01T00:00:00Z"]) expect(hackathonPhase(Date.parse(d))).toBe("live");
    expect(Date.parse("2030-06-01T00:00:00Z") <= HACKATHON_WINDOW.endMs).toBe(true);
  });
  it("les achats d'avant le 24 novembre ne comptent pas", () => {
    expect(hackathonPhase(Date.parse("2026-11-23T00:00:00Z"))).toBe("soon");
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
