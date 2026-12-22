/** Garde-fous : pas d'activité inventée, pas de message technique de la base montré aux gens, toutes les tâches cron listées. */
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { SERVER_ERROR, serverError } from "@/lib/api-error";
import { FakeDb } from "./fake-db";

const ROOT = path.resolve(__dirname, "..");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const read = (p: string) => readFileSync(p, "utf8");

let db: FakeDb;
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db }));
vi.mock("@/lib/auth/require-admin", () => ({ requireAdminApi: async () => null }));

describe("honest ui", () => {
  it("aucune mise inventée sur les cartes", () => {
    const files = [...walk(path.join(ROOT, "components/market")), ...walk(path.join(ROOT, "components/updown")), ...walk(path.join(ROOT, "components/pools"))].filter((f) => f.endsWith(".tsx"));
    expect(files.filter((f) => /Math\.random|fake/i.test(read(f))).map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("les erreurs de la base ne sortent pas des routes publiques", () => {
    const routes = walk(path.join(ROOT, "app/api")).filter((f) => f.endsWith("route.ts") && !/app\/api\/(admin|cron)\//.test(f));
    const bad = routes.filter((f) => read(f).split("\n").some((l) => /error: *(\w*(error|err)\.message *\}|String\((e|err|error)\)|\w+ instanceof Error \?)/i.test(l)));
    expect(bad.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("serverError garde le détail pour les logs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = serverError("t", { message: 'relation "x" does not exist' });
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: SERVER_ERROR });
    expect(log).toHaveBeenCalledWith("[t]", 'relation "x" does not exist');
    log.mockRestore();
  });

  it("chaque tâche cron est dans scripts/cron/jobs.txt", () => {
    const listed = read(path.join(ROOT, "scripts/cron/jobs.txt")).split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("|")[1].trim());
    expect(listed.sort()).toEqual(readdirSync(path.join(ROOT, "app/api/cron")).sort());
  });
});

describe("anciens remboursements Up/Down", () => {
  const post = async (body: unknown) => (await import("@/app/api/admin/updown/route")).POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
  it("crédite une seule fois", async () => {
    db = new FakeDb({ updown_bets: [{ id: "a", status: "refunded", payout: null, amount: 5 }] });
    expect((await post({ bet_id: "a", action: "credit" })).status).toBe(200);
    expect(db.t.updown_bets[0]).toMatchObject({ status: "refunded", payout: 5 });
    expect((await post({ bet_id: "a", action: "credit" })).status).toBe(409);
    expect((await post({ bet_id: "a", action: "already_paid" })).status).toBe(409);
    expect(db.t.updown_bets[0]).toMatchObject({ status: "refunded", payout: 5 });
  });
  it("« déjà payé » ne crédite rien, et une autre mise n'est pas touchée", async () => {
    db = new FakeDb({ updown_bets: [{ id: "a", status: "refunded", payout: null, amount: 5 }, { id: "b", status: "lost", payout: null, amount: 9 }] });
    expect((await post({ bet_id: "a", action: "already_paid" })).status).toBe(200);
    expect(db.t.updown_bets[0]).toMatchObject({ status: "paid", payout: null });
    expect((await post({ bet_id: "b", action: "credit" })).status).toBe(409);
    expect((await post({ bet_id: "a", action: "zzz" })).status).toBe(400);
  });
});
