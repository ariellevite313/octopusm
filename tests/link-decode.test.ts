import { expect, it } from "vitest";
import { decode } from "@/lib/link-preview";
it("decodes", () => {
  expect(decode("&#x442;&#xa0;&#x442;&#x44b;")).toBe("т ты");
  expect(decode("R&amp;#xe8;gles &amp;amp; caf&eacute; &#39;x&#39;")).toBe("Règles & café 'x'");
});
