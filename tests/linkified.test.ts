import { describe, it, expect } from "vitest";
import { firstLink, LINK_RE } from "@/lib/links";

describe("liens dans les messages", () => {
  it("trouve le premier lien, complet ou nu", () => {
    expect(firstLink("vas sur OMdot.fun et achète")).toBe("https://OMdot.fun");
    expect(firstLink("regarde https://x.com/OMdotFun/status/123456789, top")).toBe("https://x.com/OMdotFun/status/123456789");
    expect(firstLink("pas de lien ici, $Warren 🚀")).toBeNull();
  });
  it("coupe le texte autour des liens", () => {
    const parts = "a omdot.fun/post/1 b https://t.me/x".split(LINK_RE);
    expect(parts.filter((_, i) => i % 2 === 1)).toEqual(["omdot.fun/post/1", "https://t.me/x"]);
  });
});
