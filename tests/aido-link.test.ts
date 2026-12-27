import { beforeEach, describe, expect, it, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";

vi.mock("server-only", () => ({}));
const pv = vi.hoisted(() => ({ w: null as { sol: string | null; evm: string | null } | null }));
vi.mock("@/lib/privy-wallets", () => ({ privyWallets: async () => pv.w }));
const h = vi.hoisted(() => ({ wallet: "7KpHQZJFNtEH6z5rM3o7TMNJ7ezSpABgZyXG4dDPGBom", handle: "chefson" as string | null, t: { aido_links: [] as Record<string, unknown>[], aido_link_codes: [] as Record<string, unknown>[], wallets: [] as Record<string, unknown>[] } }));
vi.mock("@/app/api/auth/privy/route", () => ({ POST: async () => { h.t.wallets.push({ address: h.wallet }); return Response.json({ access_token: "secret-session" }); } }));
vi.mock("@/lib/social/session", () => ({ requireWallet: async () => ({ wallet: h.wallet }) }));
vi.mock("@/lib/rate-limit", () => ({ rateHit: async () => true }));
vi.mock("@/lib/profiles", () => ({ getProfiles: async () => new Map([[h.wallet, { name: "Cyrdoge", avatar_src: "/default-avatar.jpg" }]]) }));
vi.mock("viem", async (o) => ({ ...(await o<typeof import("viem")>()), createPublicClient: () => ({ readContract: async () => [h.handle ?? ""] }) }));
// Petite base en mémoire : assez pour les filtres utilisés par ces routes
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from(name: "aido_links" | "aido_link_codes" | "wallets") {
      const f: ((r: Record<string, unknown>) => boolean)[] = [];
      let op: "select" | "delete" | "update" = "select", patch = {};
      const hit = () => h.t[name].filter((r) => f.every((x) => x(r)));
      const run = () => { const l = hit(); if (op === "delete") h.t[name] = h.t[name].filter((r) => !l.includes(r)); if (op === "update") l.forEach((r) => Object.assign(r, patch)); return l; };
      const q = {
        select: () => q, delete: () => { op = "delete"; return q; }, update: (p: object) => { op = "update"; patch = p; return q; },
        eq: (k: string, v: unknown) => { f.push((r) => r[k] === v); return q; }, neq: (k: string, v: unknown) => { f.push((r) => r[k] !== v); return q; },
        is: (k: string, v: unknown) => { f.push((r) => (r[k] ?? null) === v); return q; }, gt: (k: string, v: string) => { f.push((r) => String(r[k]) > v); return q; },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        insert: async (r: Record<string, unknown>) => { h.t[name].push({ used_at: null, ...r }); return { error: null }; },
        upsert: async (r: Record<string, unknown>) => { h.t[name] = [...h.t[name].filter((x) => x.wallet !== r.wallet), r]; return { error: null }; },
        then: (ok: (v: unknown) => unknown) => { run(); return Promise.resolve({ error: null }).then(ok); },
      };
      return q;
    },
  }),
}));

import { GET as mine, PUT } from "@/app/api/aido-link/route";
import { GET, POST } from "@/app/api/v1/aido-link/route";
import { aidoLinkMessage, cleanCode, showCode } from "@/lib/aido-link";

const me = privateKeyToAccount(`0x${"11".repeat(32)}`), SOL = "7KpHQZJFNtEH6z5rM3o7TMNJ7ezSpABgZyXG4dDPGBom";
const get = (q: string) => GET(new Request(`https://omdot.fun/api/v1/aido-link?${q}`));
const post = (b: unknown) => POST(new Request("https://omdot.fun/api/v1/aido-link", { method: "POST", body: JSON.stringify(b) }));
const signed = async (om = SOL, at = new Date()) => { const message = aidoLinkMessage(om, me.address, at.toISOString()); return { message, signature: await me.signMessage({ message }) }; };
const start = async () => (await (await PUT()).json()) as { code: string; url: string };

beforeEach(() => { h.wallet = SOL; h.handle = "chefson"; h.t = { aido_links: [], aido_link_codes: [], wallets: [{ address: SOL }] }; pv.w = null; });

describe("liaison OM et Aido", () => {
  it("code créé sur OM, confirmé dans Aido, puis vu par les deux côtés", async () => {
    const { code, url } = await start();
    expect(url).toBe(`https://aidocircle.com/?om=${code}`);
    expect((await (await get(`code=${showCode(code)}`)).json()).om.name).toBe("Cyrdoge");
    const r = await post({ code, ...(await signed()) });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect((await (await mine()).json()).link.aido_handle).toBe("chefson");
    expect((await (await get(`address=${me.address}`)).json()).om.wallet).toBe(SOL);
  });
  it("un code ne sert qu'une fois, et expire", async () => {
    const { code } = await start(), s = await signed();
    await post({ code, ...s });
    expect((await post({ code, ...s })).status).toBe(404);
    const b = await start();
    h.t.aido_link_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
    expect((await get(`code=${b.code}`)).status).toBe(404);
    expect((await post({ code: b.code, ...(await signed()) })).status).toBe(404);
  });
  it("refuse une signature d'un autre wallet, un autre compte OM ou un vieux message, et laisse réessayer", async () => {
    const { code } = await start(), good = await signed();
    const other = privateKeyToAccount(`0x${"22".repeat(32)}`);
    expect((await post({ code, message: good.message, signature: await other.signMessage({ message: good.message }) })).status).toBe(400);
    expect((await post({ code, ...(await signed("AutreCompteOM")) })).status).toBe(400);
    expect((await post({ code, ...(await signed(SOL, new Date(Date.now() - 3_600_000))) })).status).toBe(400);
    expect(h.t.aido_links).toHaveLength(0);
    expect((await post({ code, ...good })).status).toBe(200);
  });
  it("sans profil Aido : refusé avec la raison", async () => {
    h.handle = null;
    const { code } = await start(), r = await post({ code, ...(await signed()) });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/No Aido profile/);
  });
  it("même wallet des deux côtés : relié en un geste", async () => {
    h.wallet = me.address.toLowerCase();
    expect(await (await PUT()).json()).toMatchObject({ ok: true, aido_handle: "chefson" });
  });
  it("relier de nouveau déplace le lien vers le nouveau compte OM", async () => {
    await post({ code: (await start()).code, ...(await signed()) });
    h.wallet = "AutreCompteOM1111111111111111111111111111111";
    expect((await post({ code: (await start()).code, ...(await signed(h.wallet)) })).status).toBe(200);
    expect(h.t.aido_links.map((l) => l.wallet)).toEqual([h.wallet]);
  });
  it("connecté dans Aido avec son compte OM : relié sans code, seulement avec son propre wallet", async () => {
    expect((await post({ token: "x", address: me.address })).status).toBe(401);
    pv.w = { sol: SOL, evm: me.address };
    expect((await post({ token: "x", address: "0x" + "9".repeat(40) })).status).toBe(401);
    expect((await post({ token: "x", address: me.address })).status).toBe(200);
    expect(h.t.aido_links[0]).toMatchObject({ wallet: SOL, aido_address: me.address.toLowerCase() });
  });
  it("personne sans compte OM : on le dit, et le compte n'est créé que si elle l'accepte", async () => {
    h.t.wallets = []; pv.w = { sol: SOL, evm: me.address }; h.handle = null;
    const b = { token: "x", address: me.address };
    expect((await (await post({ ...b, check: true })).json()).om).toBeNull();
    expect((await (await post(b)).json()).code).toBe("no_account");
    expect(h.t.wallets).toHaveLength(0);
    const txt = await (await post({ ...b, create: true })).text();
    expect(JSON.parse(txt)).toMatchObject({ ok: true, linked: false });
    expect(txt).not.toContain("secret-session");
    expect(h.t.wallets).toHaveLength(1);
    h.handle = "chefson";
    expect((await (await post({ ...b, create: true })).json()).linked).toBe(true);
  });
  it("lit un code tapé à la main", () => {
    expect(cleanCode(" abcd-efgh ")).toBe("ABCDEFGH");
    for (const v of ["ABCDEFG", "ABCD0FGH", "ABCDIFGH", 12, null]) expect(cleanCode(v)).toBeNull();
  });
});
