/** Une mise payée n'est jamais perdue ni payée deux fois. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { payOnce, signatureOf } from "@/lib/solana/pay-once";
import { recordPaid, resumePaid } from "@/lib/market/record-paid";
import { betCutoffMin, betsCloseAt } from "@/lib/updown-pause";

const raw = Uint8Array.from([1, ...Array.from({ length: 64 }, (_, i) => i + 1), 9, 9]);
const conn = (send: ReturnType<typeof vi.fn>, found = false) => ({ sendRawTransaction: send, getSignatureStatuses: vi.fn(async () => ({ value: [found ? { err: null } : null] })) }) as never;

describe("payOnce", () => {
  it("un envoi en échec ne redemande jamais de signature", async () => {
    const sign = vi.fn(async () => ({ serialize: () => raw }));
    const send = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce("SIG");
    expect(await payOnce({ signTransaction: sign }, conn(send), {} as never, undefined, 0)).toBe("SIG");
    expect(sign).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe(send.mock.calls[1][0]);
  });
  it("réponse perdue mais transaction partie : le paiement est reconnu", async () => {
    const sign = async () => ({ serialize: () => raw });
    expect(await payOnce({ signTransaction: sign }, conn(vi.fn().mockRejectedValue(new Error("timeout")), true), {} as never, undefined, 0)).toBe(signatureOf(raw));
    expect(await payOnce({ signTransaction: sign }, conn(vi.fn().mockRejectedValue(new Error("This transaction has already been processed"))), {} as never, undefined, 0)).toBe(signatureOf(raw));
  });
  it("refus dans le wallet : l'erreur remonte tout de suite", async () => {
    const sign = vi.fn(async () => { throw new Error("User rejected"); });
    await expect(payOnce({ signTransaction: sign }, conn(vi.fn()), {} as never, undefined, 0)).rejects.toThrow("rejected");
    expect(sign).toHaveBeenCalledTimes(1);
  });
});

describe("recordPaid", () => {
  const store = new Map<string, string>();
  const answer = (status: number, body = {}) => new Response(JSON.stringify(body), { status });
  beforeEach(() => { store.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) }); });
  afterEach(() => vi.unstubAllGlobals());
  const go = (f: unknown, tries = 3) => { vi.stubGlobal("fetch", f); return recordPaid("/api/x", { tx_signature: "T" }, tries, 0); };

  it("réessaie tant que la transaction n'est pas visible", async () => {
    const f = vi.fn().mockResolvedValueOnce(answer(503)).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(answer(200, { ok: true }));
    expect(await go(f)).toEqual({ ok: true, refunded: false });
    expect(store.size).toBe(0);
  });
  it("toujours en échec : la mise reste gardée, puis repart à la visite suivante", async () => {
    expect(await go(vi.fn(async () => answer(500)))).toMatchObject({ ok: false, pending: true });
    expect(store.size).toBe(1);
    vi.stubGlobal("fetch", vi.fn(async () => answer(200)));
    expect(await resumePaid()).toBe(1);
    expect(store.size).toBe(0);
  });
  it("déjà enregistrée par un essai précédent : c'est un succès", async () => { expect(await go(vi.fn(async () => answer(409)))).toMatchObject({ ok: true }); });
  it("mise rendue : signalé comme tel", async () => { expect(await go(vi.fn(async () => answer(200, { refunded: true })))).toEqual({ ok: true, refunded: true }); });
});

describe("fermeture des mises Up/Down", () => {
  it("30 min avant la fin pour 4 h, 2 h avant pour 24 h", () => {
    expect(betCutoffMin(240)).toBe(30); expect(betCutoffMin(1440)).toBe(120); expect(betCutoffMin(5)).toBe(1);
    const end = "2026-12-22T20:00:00.000Z";
    expect(new Date(betsCloseAt({ resolve_at: end, opens_at: "x", duration_min: 240 })).toISOString()).toBe("2026-12-22T19:30:00.000Z");
    expect(new Date(betsCloseAt({ resolve_at: null, opens_at: "2026-12-22T00:00:00Z", duration_min: 1440 })).toISOString()).toBe("2026-12-22T22:00:00.000Z");
  });
});
