/** Petites librairies remplacées dans vendor/ (failles de sécurité) : même résultat qu'attendu, et la connexion avec X tient toujours. */
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { PrivyClient } from "@privy-io/server-auth";

const lib = createRequire(import.meta.url)("bigint-buffer");

describe("bigint-buffer sans code natif", () => {
  it("valeurs connues", () => {
    expect(lib.toBufferLE(BigInt(1_000_000), 8).toString("hex")).toBe("40420f0000000000");
    expect(lib.toBigIntLE(Buffer.from("40420f0000000000", "hex"))).toBe(BigInt(1_000_000));
    expect(lib.toBufferBE(BigInt(258), 4).toString("hex")).toBe("00000102");
    expect(lib.toBigIntLE(Buffer.alloc(0))).toBe(BigInt(0));
  });
  it("aller-retour identique à Buffer.readBigUInt64LE", () => {
    for (let i = 0; i < 2000; i++) {
      const b = randomBytes(8), copy = Buffer.from(b);
      expect(lib.toBigIntLE(b)).toBe(b.readBigUInt64LE());
      expect(lib.toBigIntBE(b)).toBe(b.readBigUInt64BE());
      expect(lib.toBufferLE(b.readBigUInt64LE(), 8).equals(b)).toBe(true);
      expect(b.equals(copy)).toBe(true); // l'entrée n'est pas modifiée
    }
  });
});

describe("connexion avec X (Privy)", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const enc = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const token = (p: object = {}, key = privateKey) => {
    const now = Math.floor(Date.now() / 1000);
    const h = `${enc({ alg: "ES256", typ: "JWT" })}.${enc({ sid: "s", iss: "privy.io", aud: "app", sub: "did:privy:1", iat: now - 5, exp: now + 600, ...p })}`;
    return `${h}.${sign("sha256", Buffer.from(h), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  const privy = new PrivyClient("app", "secret");
  it("accepte un vrai jeton", async () => {
    expect((await privy.verifyAuthToken(token(), pem)).userId).toBe("did:privy:1");
  });
  it("refuse un jeton signé par un autre, expiré ou d'une autre app", async () => {
    await expect(privy.verifyAuthToken(token({}, generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey), pem)).rejects.toThrow();
    await expect(privy.verifyAuthToken(token({ exp: 1 }), pem)).rejects.toThrow();
    await expect(privy.verifyAuthToken(token({ aud: "autre" }), pem)).rejects.toThrow();
  });
});
