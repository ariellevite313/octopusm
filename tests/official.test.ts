import { describe, expect, it } from "vitest";
import { OFFICIAL_CHANNEL_OWNER, OFFICIAL_STORY_WALLETS } from "@/lib/official";
import { isVerified, readFrom } from "@/lib/chats";
import { groupStatuses } from "@/lib/statuses";

const row = (id: string, wallet: string, at: string) => ({ id, wallet, kind: "text" as const, media_url: null, body: id, bg: "#111111", created_at: at });

describe("official accounts", () => {
  it("creates channels without Omero, and only this account", async () => {
    expect(await isVerified(null, OFFICIAL_CHANNEL_OWNER)).toBe(true);
    // Une autre adresse passe par la règle normale (lecture de la base)
    await expect(isVerified(null, "EsR6usyjCzhgL6dZFqHRsw6pDh7CgvfHtkQzCybJMuCZ")).rejects.toBeTruthy();
  });
  it("shows official stories right after mine, even once seen", () => {
    const [a, b] = [...OFFICIAL_STORY_WALLETS];
    const rows = [row("x", "X", "2026-12-25T09:00:00Z"), row("a", a, "2026-12-25T01:00:00Z"), row("b", b, "2026-12-25T02:00:00Z"), row("m", "ME", "2026-12-25T00:00:00Z")];
    const g = groupStatuses(rows, { me: "ME", following: new Set(["X"]), seen: new Set(["b"]), official: OFFICIAL_STORY_WALLETS, profile: () => ({ name: null, username: null, avatar: null }) });
    expect(g.map((x) => x.wallet)).toEqual(["ME", a, b, "X"]);
  });
  it("does not count the whole history as unread for a new subscriber", () => {
    expect(readFrom("2000-01-01T00:00:00+00:00", "2026-12-25T10:00:00+00:00")).toBe("2026-12-24T10:00:00.000Z");
    expect(readFrom("2026-12-25T11:00:00+00:00", "2026-12-25T10:00:00+00:00")).toBe("2026-12-25T11:00:00+00:00");
  });
});
