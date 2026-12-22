import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { outcomeOf, refundAll, settle, type Bet, type BetUpdate } from "./logic.ts";

// Le second hôte est le miroir public de Binance : il répond quand le premier bloque l'adresse du serveur
const HOSTS = ["https://api.binance.com", "https://data-api.binance.vision"];
/** Les bougies d'une seconde sont publiées avec 1 à 2 s de retard */
const RESOLVE_DELAY_MS = 3_000;
/** Prix introuvable : on réessaie à chaque passage pendant 30 minutes, puis le round est annulé et remboursé */
const GIVE_UP_MS = 30 * 60_000;
const PAGE = 1000;

/** Clôture de la bougie d'une seconde qui se termine à resolve_at. Jamais le prix du moment : il serait faux si on passe en retard. */
async function closePriceAt(symbol: string, resolveAtMs: number): Promise<number | null> {
  const start = Math.floor(resolveAtMs / 1_000) * 1_000 - 1_000;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host}/api/v3/klines?symbol=${symbol}&interval=1s&startTime=${start}&endTime=${start + 999}&limit=1`, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const k = await res.json();
        const price = Number(k?.[0]?.[4]);
        if (Number(k?.[0]?.[0]) === start && Number.isFinite(price) && price > 0) return price;
        throw new Error("no candle");
      } catch (e) {
        console.warn(`[resolve-updown] ${symbol} ${host}:`, e instanceof Error ? e.message : e);
      }
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

// deno-lint-ignore no-explicit-any
type Db = any;

async function betsOf(db: Db, marketId: string): Promise<Bet[]> {
  const out: Bet[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("updown_bets").select("id, wallet_address, direction, amount, status").eq("market_id", marketId).order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return out;
  }
}

/** Écrit chaque mise une seule fois (seulement si elle n'a pas déjà été réglée), puis les commissions des parrains. */
async function applyUpdates(db: Db, bets: Bet[], updates: BetUpdate[]): Promise<void> {
  const byId = new Map(bets.map((b) => [b.id, b]));
  const losers: Bet[] = [];
  for (const u of updates) {
    const { data, error } = await db.from("updown_bets").update({ status: u.status, payout: u.payout })
      .eq("id", u.id).in("status", ["approved", "pending"]).select("id");
    if (error) { console.error("[resolve-updown] bet", u.id, error.message); continue; } // repris au passage suivant
    if (data?.length && u.status === "lost") losers.push(byId.get(u.id)!);
  }
  if (losers.length === 0) return;
  // 5 % de la mise de chaque perdant à son parrain (Up/Down : toujours en USDC)
  const referrer = new Map<string, string>();
  const wallets = [...new Set(losers.map((b) => b.wallet_address))];
  for (let i = 0; i < wallets.length; i += 200) {
    const { data } = await db.from("referrals").select("referred_wallet, referrer_wallet").in("referred_wallet", wallets.slice(i, i + 200));
    for (const r of data ?? []) referrer.set(r.referred_wallet, r.referrer_wallet);
  }
  const rows = losers.filter((b) => referrer.has(b.wallet_address)).map((b) => ({
    referrer_wallet: referrer.get(b.wallet_address)!, referred_wallet: b.wallet_address,
    amount_usdc: Math.round(Number(b.amount) * 0.05 * 1_000_000) / 1_000_000, amount_clt: 0,
  })).filter((r) => r.amount_usdc > 0);
  if (rows.length === 0) return;
  const { error } = await db.from("referral_commissions").insert(rows);
  if (error) console.error("[resolve-updown] referral_commissions:", error.message);
}

/** Ferme le round. false : un autre passage l'a déjà fait. */
async function closeMarket(db: Db, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.from("updown_markets").update(patch).eq("id", id).eq("status", "open").select("id");
  if (error) throw new Error(error.message);
  return !!data?.length;
}

Deno.serve(async (req) => {
  // Réservé au cron : clé service role ou CRON_SECRET en bearer (la clé anon publique ne suffit plus)
  {
    const auth = req.headers.get("Authorization") ?? "";
    const okWith = (k: string | undefined) => !!k && auth.length === k.length + 7 && auth === `Bearer ${k}`;
    if (!okWith(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) && !okWith(Deno.env.get("CRON_SECRET"))) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { "Content-Type": "application/json" } });
    }
  }
  const db: Db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const resolved: string[] = [], errors: string[] = [];

  // 1. Reprise : rounds fermés dont des mises n'ont pas été réglées (passage interrompu)
  //    Deux jours en arrière seulement : les cas plus anciens se règlent à la main.
  const { data: stuck } = await db.from("updown_bets").select("market_id, updown_markets!inner(status, resolve_at)").eq("status", "approved")
    .in("updown_markets.status", ["resolved", "cancelled"]).gte("updown_markets.resolve_at", new Date(Date.now() - 2 * 86_400_000).toISOString()).limit(PAGE);
  const ids = [...new Set((stuck ?? []).map((b: { market_id: string }) => b.market_id))].slice(0, 100);
  if (ids.length) {
    const { data: closed } = await db.from("updown_markets").select("*").in("id", ids);
    for (const m of closed ?? []) {
      try {
        const bets = await betsOf(db, m.id);
        const updates = m.status === "resolved" ? settle(bets, Number(m.open_price), Number(m.strike_price), Number(m.fee_rate)).updates : refundAll(bets);
        await applyUpdates(db, bets, updates);
        resolved.push(`${m.symbol} ${m.duration_min}m recovered (${updates.length} bets)`);
      } catch (e) { errors.push(`${m.id}: ${e instanceof Error ? e.message : e}`); }
    }
  }

  // 2. Rounds arrivés à leur fin, du plus ancien au plus récent (le prix de clôture devient le départ du suivant)
  const { data: expired, error: fetchErr } = await db.from("updown_markets").select("*").eq("status", "open")
    .lte("resolve_at", new Date(Date.now() - RESOLVE_DELAY_MS).toISOString()).order("resolve_at", { ascending: true });
  if (fetchErr) return new Response(JSON.stringify({ error: fetchErr.message }), { status: 500 });

  const strikes = new Map<string, number>(); // départ corrigé pendant ce passage
  for (const m of expired ?? []) {
    const name = `${m.symbol} ${m.duration_min}m`;
    try {
      const at = new Date(m.resolve_at).getTime();
      const close = await closePriceAt(m.symbol, at);
      if (close === null) {
        if (Date.now() - at < GIVE_UP_MS) { errors.push(`${name}: no price yet, will retry`); continue; }
        if (!(await closeMarket(db, m.id, { status: "cancelled" }))) continue;
        const bets = await betsOf(db, m.id);
        await applyUpdates(db, bets, refundAll(bets));
        errors.push(`${name}: no price, cancelled and refunded`);
        continue;
      }
      const strike = strikes.get(m.id) ?? Number(m.strike_price);
      const before = settle(await betsOf(db, m.id), close, strike, Number(m.fee_rate));
      if (!(await closeMarket(db, m.id, { status: before.market, open_price: close, ...(before.market === "resolved" ? { outcome: outcomeOf(close, strike) } : {}) }))) continue;

      // Mises relues après la fermeture : une mise validée entre-temps est réglée aussi
      const bets = await betsOf(db, m.id);
      const updates = before.market === "resolved" ? settle(bets, close, strike, Number(m.fee_rate)).updates : refundAll(bets);
      await applyUpdates(db, bets, updates);

      // Départ du round suivant = clôture de celui-ci, seulement s'il commence exactement à cette heure
      const { data: next } = await db.from("updown_markets").update({ strike_price: close })
        .eq("symbol", m.symbol).eq("duration_min", m.duration_min).eq("status", "open").eq("opens_at", m.resolve_at).select("id");
      if (next?.[0]) strikes.set(next[0].id, close);
      resolved.push(`${name}: ${before.market === "resolved" ? before.outcome : "refunded"} strike=${strike} close=${close} bets=${updates.length}`);
    } catch (e) {
      console.error(`[resolve-updown] ${name}`, e);
      errors.push(`${name}: ${e instanceof Error ? e.message : e}`);
    }
  }

  return new Response(JSON.stringify({ ok: true, resolved: resolved.length, details: resolved, errors }), { headers: { "Content-Type": "application/json" } });
});
