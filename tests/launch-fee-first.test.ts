/** Lancement : pas de frais payés, pas d'adresse. Une adresse n'est jamais réservée pour quelqu'un qui ne paie pas. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Keypair } from "@solana/web3.js";
import { FakeDb } from "./fake-db";

const h = vi.hoisted(() => ({ db: null as unknown, paid: vi.fn(), build: vi.fn(), onChain: vi.fn() }));
const CREATOR = Keypair.generate().publicKey.toBase58(), SIG = "5".repeat(88);
vi.mock("@/lib/social/session", () => ({ requireWallet: async () => ({ wallet: CREATOR }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => h.db }));
vi.mock("@/lib/launch/fee-check", () => ({ ensureLaunchFeePaid: h.paid }));
vi.mock("@/lib/launch/fee-tx", () => ({ buildFeeTx: async () => "FEE" }));
vi.mock("@/lib/solana/wait-tx", () => ({ waitTx: async () => null }));
vi.mock("@/lib/solana/rpc", () => ({ solanaConnection: () => ({ getMultipleAccountsInfo: h.onChain }) }));
vi.mock("@/lib/solana/dbc", () => ({ buildSplitPoolTransactions: h.build, buildStockPairedTransactions: vi.fn(), buildMetadataJson: vi.fn(), dogeLaunchEnabled: () => true, pairLaunchEnabled: () => true }));
delete process.env.SOLANA_RPC_URL;
const { POST } = await import("../app/api/launchpad/[id]/prepare-tx/route");
const { releaseUnpaid } = await import("@/lib/launch/release-unpaid");

const DOGE = "DoGEV7LASBkQbibMc5k5vKnTZoMg423GpJ5QtJEGfm7R";
const draft = (o = {}) => ({ id: "t1", creator_wallet: CREATOR, status: "pending", chain: "solana", name: "Test", ticker: "TST", supply: 1e9, mint_address: null, vanity_secret_key: null, fee_paid_at: null, tx_base64: null, tx_prepared_at: null, created_at: "2020-01-01T00:00:00Z", ...o });
const set = (t: Record<string, unknown>[], pool: Record<string, unknown>[] = []) => { const db = new FakeDb({ launchpad_tokens: t, vanity_keypair_pool: pool }); h.db = db; return db; };
const go = async (body = {}) => { const r = await POST(new Request("https://omdot.fun/x", { method: "POST", body: JSON.stringify({ walletAddress: CREATOR, ...body }) }), { params: Promise.resolve({ id: "t1" }) }); return { status: r.status, body: await r.json() }; };

beforeEach(() => { vi.clearAllMocks(); h.paid.mockResolvedValue(false); h.build.mockImplementation(async (p: { mintKeypair: Keypair }) => ({ txABase64: "A", txBBase64: "B", mintAddress: p.mintKeypair.publicKey.toBase58() })); });

describe("prepare-tx : les frais d'abord", () => {
  it("sans paiement : seulement la transaction des frais, aucune adresse créée ni enregistrée", async () => {
    const db = set([draft()]);
    const r = await go();
    expect(r).toEqual({ status: 200, body: { feeRequired: true, txABase64: "FEE", txBBase64: null, mintAddress: null } });
    expect(db.t.launchpad_tokens[0]).toMatchObject({ mint_address: null, vanity_secret_key: null });
    expect(h.build).not.toHaveBeenCalled();
  });
  it("cliquer dix fois sans payer ne donne toujours rien", async () => {
    const db = set([draft()]);
    for (let i = 0; i < 10; i++) expect((await go()).body.mintAddress).toBeNull();
    expect(db.t.launchpad_tokens[0].mint_address).toBeNull();
    expect(db.rpcs).toHaveLength(0);
  });
  it("paiement vérifié : l'adresse « om » et la transaction de la pool arrivent", async () => {
    const db = set([draft()]);
    h.paid.mockResolvedValue(true);
    const r = await go({ feeTxSig: SIG });
    expect(r.body).toMatchObject({ txABase64: null, txBBase64: "B" });
    expect(r.body.mintAddress).toMatch(/om$/);
    expect(db.t.launchpad_tokens[0].mint_address).toBe(r.body.mintAddress);
  });
  it("paiement annoncé mais invisible : ni adresse, ni second paiement demandé", async () => {
    set([draft()]);
    const r = await go({ feeTxSig: SIG });
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ code: "fee_pending" });
    expect(r.body.txABase64).toBeUndefined();
  });
  it("réserve DoGE vide : on le dit avant de faire payer", async () => {
    set([draft({ quote_asset: DOGE })]);
    const r = await go();
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/No DoGE address left/);
  });
});

describe("releaseUnpaid", () => {
  const a = Keypair.generate().publicKey.toBase58(), b = Keypair.generate().publicKey.toBase58(), c = Keypair.generate().publicKey.toBase58();
  it("rend les adresses jamais payées, sauf celles déjà sur la chaîne ou payées", async () => {
    const db = set([draft({ id: "1", mint_address: a, vanity_secret_key: "k" }), draft({ id: "2", mint_address: b, vanity_secret_key: "k", created_at: "2020-01-02T00:00:00Z" }), draft({ id: "3", mint_address: c, vanity_secret_key: "k", fee_paid_at: "2020-01-01" })]);
    h.onChain.mockResolvedValue([null, { data: "mint" }]);
    expect(await releaseUnpaid(db)).toBe(1);
    expect(db.t.launchpad_tokens.map((t) => t.mint_address)).toEqual([null, b, c]);
    expect(db.rpcs).toEqual([{ fn: "release_vanity_keypair_by_token", args: { p_token_id: "1" } }]);
  });
  it("chaîne illisible : rien n'est libéré", async () => {
    const db = set([draft({ mint_address: a, vanity_secret_key: "k" })]);
    h.onChain.mockRejectedValue(new Error("429"));
    await expect(releaseUnpaid(db)).rejects.toThrow("429");
    expect(db.t.launchpad_tokens[0].mint_address).toBe(a);
  });
});
