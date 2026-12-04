import { describe, expect, it } from "vitest";
import { hashKey, newKey } from "@/lib/v1/partner";
import { signBody } from "@/lib/v1/webhooks";
import { createHmac } from "node:crypto";

describe("partner API keys", () => {
  it("creates a key shown once, stored as a sha256 hash", () => {
    const k = newKey();
    expect(k.key.startsWith("om_live_")).toBe(true);
    expect(k.key.length).toBeGreaterThan(40);
    expect(k.hash).toBe(hashKey(k.key));
    expect(k.hash).not.toContain(k.key);
    expect(k.prefix).toBe(k.key.slice(0, 12));
    expect(newKey().key).not.toBe(k.key);
  });
  it("signs webhook bodies with HMAC-SHA256", () => {
    expect(signBody("whsec_x", "{}")).toBe(createHmac("sha256", "whsec_x").update("{}").digest("hex"));
  });
});
