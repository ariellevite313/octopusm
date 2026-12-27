import { describe, expect, it } from "vitest";
import { thumb } from "@/lib/thumb";

const U = "https://db.omdot.fun/storage/v1/object/public/avatars/abc/avatar.png?t=1";

describe("petites versions des photos", () => {
  it("réduit les images de notre stockage à la bonne taille", () => {
    expect(thumb(U, 40)).toBe(`/_next/image?url=${encodeURIComponent(U)}&w=128&q=75`);
    expect(thumb(U, 96)).toContain("&w=256&");
    expect(thumb(U, 999)).toContain("&w=640&");
  });
  it("laisse le reste tel quel", () => {
    for (const s of ["/default-avatar.jpg", "blob:x", "data:image/png;base64,x", "https://evil.example/https://db.omdot.fun/storage/v1/object/public/a.png", U.replace(".png", ".gif"), null, undefined, ""]) expect(thumb(s)).toBe(s);
  });
});
