import { describe, it, expect } from "vitest";
import { parsePreview } from "@/lib/link-preview";

describe("aperçu de lien", () => {
  it("lit les balises Open Graph", () => {
    const html = `<html><head><title>Titre page</title><meta content="Mon titre &amp; co" property="og:title"><meta property="og:image" content="/img/c.png"><meta name="description" content="Une description"><meta property="og:site_name" content="Site"></head>`;
    const p = parsePreview(html, new URL("https://www.exemple.com/a"));
    expect(p.title).toBe("Mon titre & co");
    expect(p.image).toBe("https://www.exemple.com/img/c.png");
    expect(p.description).toBe("Une description");
    expect(p.host).toBe("exemple.com");
    expect(p.site).toBe("Site");
  });
  it("prend le <title> sans og:title et refuse une image http", () => {
    const p = parsePreview(`<title>Seul titre</title><meta property="og:image" content="http://x.com/a.png">`, new URL("https://a.io"));
    expect(p.title).toBe("Seul titre");
    expect(p.image).toBeNull();
  });
});
