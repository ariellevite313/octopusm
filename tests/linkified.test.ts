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

import { encodeFile, parseFile, safeName, sniffDoc } from "@/lib/chat-files";
describe("fichiers dans les messages", () => {
  const url = "https://test.supabase.co/storage/v1/object/public/chat-files/9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin/123e4567-e89b-12d3-a456-426614174000/Rapport_final.pdf";
  it("accepte un fichier de notre stockage, refuse ailleurs", () => {
    expect(parseFile(encodeFile({ url, name: "Rapport final.pdf", size: 1200 }))?.name).toBe("Rapport final.pdf");
    expect(parseFile(encodeFile({ url: "https://evil.com/a.pdf", name: "a.pdf", size: 10 }))).toBeNull();
    // Même chemin, autre domaine : refusé (faux document vers un site piégé)
    expect(parseFile(encodeFile({ url: url.replace("test.supabase.co", "evil.com"), name: "a.pdf", size: 10 }))).toBeNull();
    expect(parseFile(encodeFile({ url, name: "virus.exe", size: 10 }))).toBeNull();
    expect(parseFile(encodeFile({ url, name: "gros.pdf", size: 11 * 1024 * 1024 }))).toBeNull();
  });
  it("vérifie le contenu réel", () => {
    expect(sniffDoc("pdf", new TextEncoder().encode("%PDF-1.7 ..."))).toBe(true);
    expect(sniffDoc("pdf", new Uint8Array([0x4d, 0x5a, 0, 0, 0]))).toBe(false);
    expect(sniffDoc("txt", new TextEncoder().encode("bonjour à tous"))).toBe(true);
    expect(safeName("../../etc/pa:ss?.pdf")).toBe("....etcpass.pdf");
  });
});
