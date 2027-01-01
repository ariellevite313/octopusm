import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/trade-card", () => ({ TERMINAL_CHAINS: ["solana", "arc", "base"] }));
import { terminalMeta } from "@/lib/og/terminal-meta";

const MINT = "8LyJRtCnRFAQw8WSixUZMK3XRhNUvq5DaqXBwtvjJtom";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const og = (m: any) => m.openGraph as { title: string; url: string; images: { url: string }[] };

describe("aperçu des liens du Terminal", () => {
  it("token lancé sur OM : son nom et sa carte", () => {
    const m = terminalMeta(MINT, undefined, { name: "TaskKash", ticker: "TKASH", description: null });
    expect(og(m).title).toBe("TaskKash ($TKASH) on OMdotfun");
    expect(og(m).images[0].url).toBe(`/api/og/token/${MINT}?wide=1`);
    expect(m.alternates?.canonical).toBe(`https://omdot.fun/terminal?mint=${MINT}`);
  });
  it("autre token : sa carte, avec son réseau", () => {
    const a = "0x" + "a".repeat(40);
    expect(og(terminalMeta(a, "base", null)).images[0].url).toBe(`/api/og/token/${a}?wide=1&chain=base`);
  });
  it("sans token, ou adresse et réseau inventés : image générale", () => {
    for (const x of [undefined, "abc", "../../x", MINT + "&x=1"]) expect(og(terminalMeta(x, "evil&y=1", null)).images[0].url).toBe("/api/og/terminal");
  });
});
