/** Fausse base pour les tests navigateur : répond vide partout, sauf quelques rounds Up/Down. Aucune vraie donnée. */
import http from "node:http";
const H = 3600_000, now = Date.now(), iso = (ms) => new Date(ms).toISOString();
const round = (id, endIn) => ({ id, symbol: "BTCUSDT", duration_min: 240, strike_price: 100000, open_price: null, opens_at: iso(now + endIn - 4 * H), closes_at: iso(now + endIn - H / 2), resolve_at: iso(now + endIn), status: "open", outcome: null, pool_up: 60, pool_down: 40, fee_rate: 5 });
export const OPEN = "11111111-1111-4111-8111-111111111111", CLOSED = "22222222-2222-4222-8222-222222222222";
const rounds = [round(OPEN, 3 * H), round(CLOSED, H / 4)];
http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), one = (q.headers.accept ?? "").includes("pgrst.object");
  let rows = [];
  if (u.pathname.endsWith("/updown_markets")) { const id = u.searchParams.get("id")?.slice(3); rows = id ? rounds.filter((m) => m.id === id) : rounds; }
  // Limiteur de requêtes : autorise, comme la vraie base en temps normal
  if (u.pathname.endsWith("/rpc/rl_hit")) { r.writeHead(200, { "content-type": "application/json" }); return r.end("true"); }
  const miss = one && !rows.length;
  r.writeHead(miss ? 406 : 200, { "content-type": "application/json", "content-range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*" });
  r.end(miss ? '{"code":"PGRST116","message":"0 rows"}' : JSON.stringify(one ? rows[0] : rows));
}).listen(Number(process.env.FAKE_DB_PORT ?? 54999));
