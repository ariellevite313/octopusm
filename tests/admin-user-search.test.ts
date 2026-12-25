import { describe, expect, it } from "vitest";
import { searchTerm } from "@/lib/admin-user-search";
const W = "8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks";
describe("admin user search", () => {
  it("accepts an address, a part of it, a username or a profile link", () => {
    expect(searchTerm(` ${W} `)).toBe(W); expect(searchTerm("8KWTk8")).toBe("8KWTk8"); expect(searchTerm("@chefson")).toBe("chefson");
    expect(searchTerm(`https://omdot.fun/profile/${W}`)).toBe(W); expect(searchTerm("https://omdot.fun/@chefson?x=1")).toBe("chefson");
    expect(searchTerm("Éloïse 王")).toBe("Éloïse 王"); expect(searchTerm(null)).toBe("");
  });
  it("removes everything that could change the query", () => {
    expect(searchTerm('a",role.eq.admin)*%\\')).toBe("arole.eq.admin");
    expect(searchTerm("x".repeat(500))).toHaveLength(80);
  });
});
