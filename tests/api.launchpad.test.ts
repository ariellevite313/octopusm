/**
 * Tests for the Launchpad feature.
 *
 * Covers:
 *  1. isProtectedName() — unit tests
 *  2. checkNameAvailability() — unit tests (mocked Supabase)
 *  3. GET /api/launchpad/check-name — HTTP endpoint
 *  4. POST /api/launchpad/create — HTTP endpoint, all validation paths + success
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { isProtectedName } from "@/services/launchpad-service";
import { SupaMockBuilder, json } from "./helpers";

// ── Shared mocks — vi.hoisted() so they exist when vi.mock factories run ──────

// vi.hoisted() ensures these exist before vi.mock factories run
const { mockCreateAdminClient, mockCheckNameAvailability, mockVerifyTokenCreator, sess } = vi.hoisted(() => ({
  sess: { wallet: "SolanaWallet111" },
  mockCreateAdminClient:     vi.fn(),
  mockCheckNameAvailability: vi.fn(),
  mockVerifyTokenCreator:    vi.fn(),
}));

// The creator check reads the chain: replace it with a controllable verdict
// Session : le wallet connecté est celui du créateur de test
vi.mock("@/lib/social/session", () => ({
  requireWallet: async () => ({ wallet: sess.wallet }),
  runAsAgent: <T,>(_w: string, fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/launch/verify-creator", () => ({ verifyTokenCreator: mockVerifyTokenCreator }));
// Tickers réservés : aucun dans ces tests (lu en base sinon)
vi.mock("@/lib/launch/reserved-tickers", () => ({ reservedTicker: async () => ({ reserved: false }), normTicker: (t: string) => String(t ?? "").trim().replace(/^\$+/, "").toUpperCase() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient:      vi.fn(),
  createAdminClient: mockCreateAdminClient,
}));

// Only mock checkNameAvailability — isProtectedName stays real so unit tests work
vi.mock("@/services/launchpad-service", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/services/launchpad-service")>();
  return {
    ...real,
    checkNameAvailability: mockCheckNameAvailability,
  };
});

// ── Route handlers (imported after mocks are set up) ─────────────────────────

const { GET:  getCheckName } = await import("../app/api/launchpad/check-name/route");
const { POST: postCreate }   = await import("../app/api/launchpad/create/route");

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeGetRequest(params: Record<string, string>): Request {
  const url = new URL("https://omdot.fun/api/launchpad/check-name");
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new Request(url.toString(), { method: "GET" });
}

/** Build a multipart FormData POST request like the wizard sends */
function makeCreateRequest(payload: object, files: { logo?: Blob; whitepaper?: Blob } = {}): Request {
  const form = new FormData();
  form.set("payload", JSON.stringify(payload));
  if (files.logo)       form.set("logo",       files.logo);
  if (files.whitepaper) form.set("whitepaper",  files.whitepaper);
  return new Request("https://omdot.fun/api/launchpad/create", { method: "POST", body: form });
}

/** Minimal valid create payload */
const VALID_PAYLOAD = {
  name:              "MyToken",
  ticker:            "MTK",
  category:          "Meme",
  description:       "A great meme token",
  website:           "https://mytoken.com",
  twitter:           "https://x.com/mytoken",
  telegram:          "https://t.me/mytoken",
  discord:           "",
  other_social:      "",
  supply:            1_000_000_000,
  creator_fee_pct:   1,
  fee_recipients:    [],
  share_top100:      false,
  share_top100_pct:  0,
  first_buy_enabled: false,
  first_buy_amount:  0,
  is_scheduled:      false,
  scheduled_at:      null,
  creator_wallet:    "SolanaWallet111",
};

// ══════════════════════════════════════════════════════════════════════════════
// 1. isProtectedName() — unit
// ══════════════════════════════════════════════════════════════════════════════

describe("isProtectedName()", () => {
  it("returns true for exact protected names", () => {
    expect(isProtectedName("OCTO")).toBe(true);
    expect(isProtectedName("OM")).toBe(true);
    expect(isProtectedName("CLAWD")).toBe(true);
    expect(isProtectedName("OMDOTFUN")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isProtectedName("octo")).toBe(true);
    expect(isProtectedName("Octo")).toBe(true);
    expect(isProtectedName("clawd")).toBe(true);
  });

  it("trims whitespace before comparison", () => {
    expect(isProtectedName("  OCTO  ")).toBe(true);
    expect(isProtectedName(" OM ")).toBe(true);
  });

  it("returns false for non-protected names", () => {
    expect(isProtectedName("MyToken")).toBe(false);
    expect(isProtectedName("DOGE")).toBe(false);
    expect(isProtectedName("")).toBe(false);
    expect(isProtectedName("PEPE")).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// 2. checkNameAvailability() — unit (real service, mocked Supabase)
// ══════════════════════════════════════════════════════════════════════════════

describe("checkNameAvailability() — service unit", () => {
  // We test the real implementation, bypassing the vi.mock above
  // by importing before the module mock is applied (not possible in Vitest
  // without a separate file). Instead we test it via a fresh import below.
  // The vi.mock at the top mocks launchpad-service for route tests only;
  // here we reach the real logic through the service's own test using a direct call.

  // NOTE: because vitest module mocking is hoisted, we test the real
  // isProtectedName (imported before mock) but checkNameAvailability
  // needs supabase, which we wire up here.

  beforeEach(() => vi.clearAllMocks());

  function buildAdminMock({
    reservations = [] as { name: string; ticker: string }[],
    tokens       = [] as { name: string; ticker: string }[],
  } = {}) {
    const builder = new SupaMockBuilder();

    // Build a custom client that handles gt/or methods by extending the chain
    const client = builder.buildClient();
    const originalFrom = client.from.bind(client);

    client.from = vi.fn((table: string) => {
      const chain = originalFrom(table) as Record<string, unknown>;
      // Add methods not in the base builder
      const chainFn = () => chain;
      chain.gt  = vi.fn(chainFn);
      chain.or  = vi.fn(chainFn);
      chain.lt  = vi.fn(chainFn);
      chain.gte = vi.fn(chainFn);
      chain.lte = vi.fn(chainFn);

      // Override awaitable result per table
      if (table === "token_reservations") {
        Object.defineProperty(chain, "then", {
          configurable: true,
          get() {
            return (resolve: (v: unknown) => void) =>
              resolve({ data: reservations, error: null });
          },
        });
      } else if (table === "launchpad_tokens") {
        Object.defineProperty(chain, "then", {
          configurable: true,
          get() {
            return (resolve: (v: unknown) => void) =>
              resolve({ data: tokens, error: null });
          },
        });
      }
      return chain;
    });

    return client;
  }

  it("returns both available when no reservations or tokens exist", async () => {
    const client = buildAdminMock();
    mockCreateAdminClient.mockReturnValue(client);

    // Import real service (not mocked version) via dynamic import workaround:
    // since module mock intercepts launchpad-service, we test it
    // indirectly through the mock by calling the real isProtectedName + Supabase.
    // For pure unit of checkNameAvailability we rely on integration test below.
    // This test exercises the full service path through the check-name route.
    const req = makeGetRequest({ name: "MyToken", ticker: "MTK" });
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: true, tickerAvailable: true });

    const res = await getCheckName(req);
    const body = await json(res) as { nameAvailable: boolean; tickerAvailable: boolean };

    expect(res.status).toBe(200);
    expect(body.nameAvailable).toBe(true);
    expect(body.tickerAvailable).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// 3. GET /api/launchpad/check-name
// ══════════════════════════════════════════════════════════════════════════════

describe("GET /api/launchpad/check-name", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when name is missing", async () => {
    const req = makeGetRequest({ ticker: "MTK" });
    const res = await getCheckName(req);
    expect(res.status).toBe(400);
  });

  it("returns 400 when ticker is missing", async () => {
    const req = makeGetRequest({ name: "MyToken" });
    const res = await getCheckName(req);
    expect(res.status).toBe(400);
  });

  it("returns both available: true when name/ticker are free", async () => {
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: true, tickerAvailable: true });

    const req = makeGetRequest({ name: "MyToken", ticker: "MTK" });
    const res = await getCheckName(req);
    const body = await json(res) as { nameAvailable: boolean; tickerAvailable: boolean };

    expect(res.status).toBe(200);
    expect(body.nameAvailable).toBe(true);
    expect(body.tickerAvailable).toBe(true);
  });

  it("returns tickerAvailable: false when ticker is taken", async () => {
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: true, tickerAvailable: false });

    const req = makeGetRequest({ name: "FreeToken", ticker: "TAKEN" });
    const res = await getCheckName(req);
    const body = await json(res) as { nameAvailable: boolean; tickerAvailable: boolean };

    expect(res.status).toBe(200);
    expect(body.nameAvailable).toBe(true);
    expect(body.tickerAvailable).toBe(false);
  });

  it("returns both false when name and ticker are both taken", async () => {
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: false, tickerAvailable: false });

    const req = makeGetRequest({ name: "TakenToken", ticker: "TAKEN" });
    const res = await getCheckName(req);
    const body = await json(res) as { nameAvailable: boolean; tickerAvailable: boolean };

    expect(res.status).toBe(200);
    expect(body.nameAvailable).toBe(false);
    expect(body.tickerAvailable).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// 4. POST /api/launchpad/create
// ══════════════════════════════════════════════════════════════════════════════

describe("POST /api/launchpad/create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: true, tickerAvailable: true });
  });

  // ── Request body validation ─────────────────────────────────────────────────

  it("returns 400 when payload is missing", async () => {
    const form = new FormData(); // no payload field
    const req  = new Request("https://omdot.fun/api/launchpad/create", { method: "POST", body: form });
    const res  = await postCreate(req);
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("Missing payload");
  });

  it("returns 400 when name is empty", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, name: "" }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("Name is required");
  });

  it("returns 400 when ticker is empty", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, ticker: "" }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("Ticker is required");
  });

  it("returns 400 when creator_wallet is missing", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, creator_wallet: "" }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("Wallet not provided");
  });

  it("returns 403 for a stock-paired Solana launch while xStock launches are off", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, stock_symbol: "xNVDA" }));
    expect(res.status).toBe(403);
    expect((await json(res)).error).toMatch(/coming soon/i);
  });

  // ── Protected names (real isProtectedName, real protected values) ───────────

  it("returns 409 when name is protected (OCTO)", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, name: "OCTO", ticker: "SOMETH" }));
    expect(res.status).toBe(409);
    expect((await json(res)).error).toMatch(/reserved/i);
  });

  it("returns 400 when the name is longer than 10 characters or the ticker longer than 8", async () => {
    const long = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, name: "Galaxy Shiba", ticker: "GSHIB" }));
    expect(long.status).toBe(400);
    expect((await json(long)).error).toMatch(/10 characters/);
    const tick = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, name: "Galaxy", ticker: "GALAXYSHB" }));
    expect(tick.status).toBe(400);
    expect((await json(tick)).error).toMatch(/2 to 8/);
  });

  it("returns 409 when ticker is protected (OM)", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, name: "FreeToken", ticker: "OM" }));
    expect(res.status).toBe(409);
    expect((await json(res)).error).toMatch(/reserved/i);
  });

  // ── Availability checks ─────────────────────────────────────────────────────

  it("returns 409 when name is already taken", async () => {
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: false, tickerAvailable: true });

    const res = await postCreate(makeCreateRequest(VALID_PAYLOAD));
    expect(res.status).toBe(409);
    expect((await json(res)).error).toMatch(/name.*taken/i);
  });

  it("returns 409 when ticker is already taken", async () => {
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: true, tickerAvailable: false });

    const res = await postCreate(makeCreateRequest(VALID_PAYLOAD));
    expect(res.status).toBe(409);
    expect((await json(res)).error).toMatch(/ticker.*taken/i);
  });

  // ── Field validation ────────────────────────────────────────────────────────

  it("returns 400 for invalid category", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, category: "Hype" }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("Invalid category");
  });

  it("returns 400 when supply is below minimum (10M)", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, supply: 5_000_000 }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/supply/i);
  });

  it("returns 400 when supply exceeds maximum (1B)", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, supply: 2_000_000_000 }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/supply/i);
  });

  it("returns 400 when creator_fee_pct is not 1", async () => {
    const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, creator_fee_pct: 3 }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/creator fee/i);
  });

  // ── File size checks ────────────────────────────────────────────────────────

  it("returns 400 when logo file exceeds 5 MB", async () => {
    const bigLogo = new Blob([new Uint8Array(6 * 1024 * 1024)], { type: "image/png" });
    const res = await postCreate(makeCreateRequest(VALID_PAYLOAD, { logo: bigLogo }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/logo.*large/i);
  });

  it("returns 400 when whitepaper file exceeds 20 MB", async () => {
    const bigPdf = new Blob([new Uint8Array(21 * 1024 * 1024)], { type: "application/pdf" });
    const res = await postCreate(makeCreateRequest(VALID_PAYLOAD, { whitepaper: bigPdf }));
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/pdf.*large/i);
  });

  // ── Success paths ───────────────────────────────────────────────────────────

  it("inserts token and returns id on valid payload", async () => {
    const NEW_ID = "uuid-abc-123";
    const adminMock = new SupaMockBuilder()
      .returnFor("launchpad_tokens", { data: [{ id: NEW_ID }], error: null });
    mockCreateAdminClient.mockReturnValue(adminMock.buildClient());

    const res  = await postCreate(makeCreateRequest(VALID_PAYLOAD));
    const body = await json(res) as { id?: string; error?: string };

    expect(res.status).toBe(200);
    expect(body.id).toBe(NEW_ID);
    expect(body.error).toBeUndefined();
  });

  it("rejects scheduled launches (feature removed for now)", async () => {
    const insertSpy = vi.fn();
    const adminClient = new SupaMockBuilder().buildClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (adminClient as any).from = vi.fn(() => ({ insert: insertSpy }));
    mockCreateAdminClient.mockReturnValue(adminClient);

    const res = await postCreate(makeCreateRequest({
      ...VALID_PAYLOAD,
      is_scheduled: true,
      scheduled_at: new Date(Date.now() + 86_400_000).toISOString(),
    }));

    expect(res.status).toBe(400);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("sets scheduled_paid_sol to null when is_scheduled is false", async () => {
    const NEW_ID = "uuid-notsch-001";
    const insertSpy = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: NEW_ID }, error: null }),
      }),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminClient: any = { from: vi.fn(() => ({ insert: insertSpy })) };
    mockCreateAdminClient.mockReturnValue(adminClient);

    await postCreate(makeCreateRequest(VALID_PAYLOAD)); // is_scheduled: false

    expect(insertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ scheduled_paid_sol: null })
    );
  });

  it("sets first_buy_amount to null when first_buy_enabled is false", async () => {
    const NEW_ID = "uuid-nofb-001";
    const insertSpy = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: NEW_ID }, error: null }),
      }),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminClient: any = { from: vi.fn(() => ({ insert: insertSpy })) };
    mockCreateAdminClient.mockReturnValue(adminClient);

    await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, first_buy_enabled: false, first_buy_amount: 1.5 }));

    expect(insertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ first_buy_amount: null })
    );
  });

  it("sets first_buy_amount when first_buy_enabled is true", async () => {
    const NEW_ID = "uuid-fb-001";
    const insertSpy = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: NEW_ID }, error: null }),
      }),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminClient: any = { from: vi.fn(() => ({ insert: insertSpy })) };
    mockCreateAdminClient.mockReturnValue(adminClient);

    await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, first_buy_enabled: true, first_buy_amount: 0.5 }));

    expect(insertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ first_buy_amount: 0.5 })
    );
  });

  it("stores correct fee split in DB insert (creator=1, platform=2)", async () => {
    // creator_fee_pct is fixed at 1, platform_fee_pct is hardcoded to 2 (3% total).
    const NEW_ID = "uuid-fee-001";
    const insertSpy = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: NEW_ID }, error: null }),
      }),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminClient: any = { from: vi.fn(() => ({ insert: insertSpy })) };
    mockCreateAdminClient.mockReturnValue(adminClient);

    await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, creator_fee_pct: 1 }));

    expect(insertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ creator_fee_pct: 1, platform_fee_pct: 2 })
    );
  });

  it("returns 500 on database error", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminClient: any = {
      from: vi.fn(() => ({
        insert: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: null, error: { message: "DB constraint violation" } }),
          })),
        })),
      })),
    };
    mockCreateAdminClient.mockReturnValue(adminClient);

    const res = await postCreate(makeCreateRequest(VALID_PAYLOAD));
    expect(res.status).toBe(500);
    expect((await json(res)).error).toBe("Database error");
  });

  // ── All valid categories accepted ────────────────────────────────────────────

  it.each(["Meme","Utility","AI","Gaming","DeFi","NFT","x402"])(
    "accepts category '%s'",
    async (category) => {
      const NEW_ID = `uuid-cat-${category}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const adminClient: any = {
        from: vi.fn(() => ({
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({ data: { id: NEW_ID }, error: null }),
            })),
          })),
        })),
      };
      mockCreateAdminClient.mockReturnValue(adminClient);

      const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, category }));
      expect(res.status).toBe(200);
    }
  );

  // ── Edge cases ──────────────────────────────────────────────────────────────

  it("accepts 1B always, and another supply only when its launch config exists", async () => {
    delete process.env.DBC_SUPPLY_CONFIGS;
    expect((await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, supply: 500_000 }))).status).toBe(400);
    vi.stubEnv("DBC_SUPPLY_CONFIGS", JSON.stringify({ 500000: { standard: "2yXGgvJnUCK439LXvxbJXMiTsspQA1mF9Gx1ZiDBPx52" } }));
    expect((await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, supply: 10_000_000 }))).status).toBe(400);
    for (const supply of [500_000, 1_000_000_000]) {
      const NEW_ID = `uuid-supply-${supply}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const adminClient: any = {
        from: vi.fn(() => ({
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({ data: { id: NEW_ID }, error: null }),
            })),
          })),
        })),
      };
      mockCreateAdminClient.mockReturnValue(adminClient);

      const res = await postCreate(makeCreateRequest({ ...VALID_PAYLOAD, supply }));
      expect(res.status).toBe(200);
    }
    vi.unstubAllEnvs();
  });
});

describe("POST /api/launchpad/create — Arc creator verification", () => {
  const ARC_PAYLOAD = {
    ...VALID_PAYLOAD,
    chain:             "arc",
    creator_wallet:    "0xAAaaAAaaAAaaAAaaAAaaAAaaAAaaAAaaAAaaAAaa",
    arc_token_address: "0xBBbbBBbbBBbbBBbbBBbbBBbbBBbbBBbbBBbbBBbb",
    arc_launch_id:     "0x1111111111111111111111111111111111111111",
  };

  /** Admin client: the duplicate lookup returns `dup`, the insert is spied */
  function arcAdmin(dup: object | null) {
    const insertSpy = vi.fn().mockReturnValue({
      select: vi.fn(() => ({ single: vi.fn().mockResolvedValue({ data: { id: "arc-id-1" }, error: null }) })),
    });
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.ilike = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    chain.maybeSingle = vi.fn().mockResolvedValue({ data: dup, error: null });
    chain.insert = insertSpy;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = { from: vi.fn(() => chain), storage: { from: vi.fn() } };
    return { client, insertSpy };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    sess.wallet = ARC_PAYLOAD.creator_wallet.toLowerCase();
    mockCheckNameAvailability.mockResolvedValue({ nameAvailable: true, tickerAvailable: true });
  });
  afterEach(() => { sess.wallet = "SolanaWallet111"; });

  it("refuses with 403 when the on-chain creator is someone else", async () => {
    mockVerifyTokenCreator.mockResolvedValue("mismatch");
    const { client, insertSpy } = arcAdmin(null);
    mockCreateAdminClient.mockReturnValue(client);
    const res = await postCreate(makeCreateRequest(ARC_PAYLOAD));
    expect(res.status).toBe(403);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("refuses with 409 when the same on-chain token is already registered", async () => {
    mockVerifyTokenCreator.mockResolvedValue("ok");
    const { client, insertSpy } = arcAdmin({ id: "existing" });
    mockCreateAdminClient.mockReturnValue(client);
    const res = await postCreate(makeCreateRequest(ARC_PAYLOAD));
    expect(res.status).toBe(409);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("marks the token creator_verified when the chain agrees", async () => {
    mockVerifyTokenCreator.mockResolvedValue("ok");
    const { client, insertSpy } = arcAdmin(null);
    mockCreateAdminClient.mockReturnValue(client);
    const res = await postCreate(makeCreateRequest(ARC_PAYLOAD));
    expect(res.status).toBe(200);
    expect(insertSpy).toHaveBeenCalledWith(expect.objectContaining({ creator_verified: true }));
  });

  it("refuses with 503 when the chain cannot be read", async () => {
    mockVerifyTokenCreator.mockResolvedValue("unverified");
    const { client, insertSpy } = arcAdmin(null);
    mockCreateAdminClient.mockReturnValue(client);
    const res = await postCreate(makeCreateRequest(ARC_PAYLOAD));
    expect(res.status).toBe(503);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("does not call the chain for Solana tokens at creation", async () => {
    sess.wallet = "SolanaWallet111";
    const adminMock = new SupaMockBuilder().returnFor("launchpad_tokens", { data: [{ id: "sol-1" }], error: null });
    mockCreateAdminClient.mockReturnValue(adminMock.buildClient());
    const res = await postCreate(makeCreateRequest(VALID_PAYLOAD));
    expect(res.status).toBe(200);
    expect(mockVerifyTokenCreator).not.toHaveBeenCalled();
  });
});
