import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { scanDocument } from "@/lib/doc-scan";

const f = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/docs/${n}`));

describe("documents piégés", () => {
  it("PDF sain accepté", () => expect(scanDocument("pdf", f("clean.pdf"))).toBeNull());
  it("PDF avec JavaScript refusé", () => expect(scanDocument("pdf", f("js.pdf"))).toMatch(/JavaScript/));
  it("JavaScript écrit en #xx refusé", () => expect(scanDocument("pdf", f("hex.pdf"))).toMatch(/JavaScript/));
  it("lancement de programme caché dans un flux compressé refusé", () => expect(scanDocument("pdf", f("hidden.pdf"))).toMatch(/launch/));
  it("Word sain accepté", () => expect(scanDocument("docx", f("clean.docx"))).toBeNull());
  it("Word avec macros refusé", () => expect(scanDocument("docx", f("macro.docm.docx"))).toMatch(/macros/));
  it("Word avec modèle distant refusé", () => expect(scanDocument("docx", f("remote.docx"))).toMatch(/Internet/));
  it("RTF avec objet refusé", () => expect(scanDocument("rtf", new TextEncoder().encode("{\\rtf1 {\\object\\objemb {\\objdata 0105}}}"))).toMatch(/active object/));
  it("CSV avec commande refusé", () => expect(scanDocument("csv", new TextEncoder().encode("nom,prix\n=cmd|' /C calc'!A0,1"))).toMatch(/commands/));
  it("CSV normal accepté", () => expect(scanDocument("csv", new TextEncoder().encode("nom,prix\nOmero,-5\nWarren,3"))).toBeNull());
});
