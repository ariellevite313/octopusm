/** Inscriptions ouvertes avant le début, et vérification du site tolérante aux protections anti-robots. */
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));
// La vérification passe par safeHttps (connexion revérifiée contre le DNS rebinding)
const safeHttps = vi.fn();
vi.mock("@/lib/mcp/fetch-image", () => ({ safeHttps: (...a: unknown[]) => safeHttps(...a) }));

import { applicationsOpen, hackathonPhase, HACKATHON } from "@/lib/hackathon/config";
import { siteIsReachable } from "@/lib/hackathon/apply";

describe("applicationsOpen", () => {
  it("is open before the start, during the hackathon, and closed after the end", () => {
    const before = Date.parse(HACKATHON.startsAt) - 13 * 86400_000;
    expect(hackathonPhase(before)).toBe("soon");
    expect(applicationsOpen(before)).toBe(true);
    expect(applicationsOpen(Date.parse(HACKATHON.startsAt) + 1000)).toBe(true);
    expect(applicationsOpen(Date.parse(HACKATHON.endsAt) + 1000)).toBe(false);
  });
});

describe("clôture au 15 décembre", () => {
  it("ouvre jusqu'au 15 décembre, ferme après", () => {
    expect(applicationsOpen(Date.parse("2026-12-15T12:00:00Z"))).toBe(true);
    expect(applicationsOpen(Date.parse("2026-12-16T00:00:01Z"))).toBe(false);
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
