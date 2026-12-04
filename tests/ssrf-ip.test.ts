import { describe, it, expect } from "vitest";
import { privateIp } from "@/lib/mcp/fetch-image";
describe("privateIp", () => {
  it("blocks", () => { for (const ip of ["127.0.0.1","::1","::","::ffff:7f00:1","::ffff:127.0.0.1","64:ff9b::7f00:1","2002:7f00:1::","fec0::1","fe80::1","fd00::1","198.18.0.1","10.1.2.3","::ffff:a9fe:a9fe","zz"]) expect(privateIp(ip), ip).toBe(true); });
  it("allows", () => { for (const ip of ["8.8.8.8","2606:4700::1111","::ffff:808:808","2002:808:808::"]) expect(privateIp(ip), ip).toBe(false); });
});
