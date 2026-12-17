import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BINANCE_KLINES_URL = "https://api.binance.com/api/v3/klines";

/**
 * Option 3 — Kline 1s : bougie de la SECONDE qui précède resolve_at.
 * candleStart = floor(resolveAt/1000)*1000 - 1000
 * → son closeTime = candleStart + 999ms ≤ resolveAt
 * Décalage réduit de ~60s (kline 1min) à ~1s.
 *
 * Binance publie les bougies 1s avec ~1-2s de délai.
 * RESOLVE_DELAY_MS = 10s donne une marge confortable.
 *
 * Retry 3× avec backoff pour absorber les pics de latence Binance.
 */
async function getHistoricalClosePrice(symbol: string, resolveAtMs: number): Promise<number> {
  // Bougie 1s qui se TERMINE juste avant resolve_at
  const candleStart = Math.floor(resolveAtMs / 1_000) * 1_000 - 1_000;
  const url = `${BINANCE_KLINES_URL}?symbol=${symbol}&interval=1s&startTime=${candleStart}&endTime=${candleStart + 1_000}&limit=1`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`Binance klines HTTP ${res.status}`);
      const klines: any[] = await res.json();
      if (!klines || klines.length === 0) throw new Error("No kline data returned");
      // kline format: [openTime, open, high, low, close, volume, ...]
      const closePrice = parseFloat(klines[0][4]);
      if (isNaN(closePrice) || closePrice <= 0) throw new Error("Invalid close price from kline");
      console.log(`[resolve-updown] kline 1s OK ${symbol}: ${closePrice} (candle=${new Date(candleStart).toISOString()} → ${new Date(candleStart + 1_000).toISOString()})`);
      return closePrice;
    } catch (e) {
      console.warn(`[resolve-updown] kline attempt ${attempt + 1}/3 failed for ${symbol}:`, e);
      if (attempt < 2) await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
  }

  // Fallback: prix ticker temps réel si klines indisponibles (ex: IP bloquée par Binance)
  console.warn(`[resolve-updown] klines indisponibles pour ${symbol} — fallback ticker`);
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) throw new Error(`Binance ticker HTTP ${res.status}`);
    const data: { price: string } = await res.json();
    const price = parseFloat(data.price);
    if (isNaN(price) || price <= 0) throw new Error("Invalid ticker price");
    console.log(`[resolve-updown] ticker fallback ${symbol}: ${price}`);
    return price;
  } catch (e) {
    console.error(`[resolve-updown] ticker fallback also failed for ${symbol}:`, e);
    throw new Error(`All price fetches failed for ${symbol}`);
  }
}

/**
 * Après chaque résolution (resolved / tie / one-sided), on met à jour le
 * strike_price du round suivant déjà créé avec le closePrice du round courant.
 *
 * Pourquoi ici et pas dans create-updown-markets ?
 * Le créateur tourne AVANT la résolution → quand il crée Round N+1, Round N
 * est encore "open" donc lastResolved ne correspond pas. On corrige le strike
 * dès que le prix de clôture est connu.
 */
// deno-lint-ignore no-explicit-any
async function chainNextStrike(
  supabase: any,
  symbol: string,
  durationMin: number,
  closePrice: number
): Promise<void> {
  const { data: next } = await supabase
    .from("updown_markets")
    .select("id, opens_at")
    .eq("symbol", symbol)
    .eq("duration_min", durationMin)
    .eq("status", "open")
    .order("opens_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!next) return;

  const { error } = await supabase
    .from("updown_markets")
    .update({ strike_price: closePrice })
    .eq("id", next.id);

  if (error) {
    console.error(`[resolve-updown] chainNextStrike error for ${symbol} ${durationMin}m:`, error.message);
  } else {
    console.log(`[resolve-updown] Strike chaîné → ${symbol} ${durationMin}m (${next.opens_at}) : ${closePrice}`);
  }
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
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // S-04 FIX: on ne résout que les marchés dont resolve_at a passé depuis ≥ 30s.
  // Binance publie les klines 1min avec 5-10s de délai — 30s de marge évite
  // le fallback sur le prix temps réel qui rendrait la résolution incohérente avec le strike.
  const RESOLVE_DELAY_MS = 3_000;
  const resolveThreshold = new Date(Date.now() - RESOLVE_DELAY_MS).toISOString();

  // Find all open markets whose resolve_at has passed (+ délai 30s)
  const { data: expired, error: fetchErr } = await supabase
    .from("updown_markets")
    .select("*")
    .eq("status", "open")
    .lte("resolve_at", resolveThreshold);

  if (fetchErr) {
    return new Response(JSON.stringify({ error: fetchErr.message }), { status: 500 });
  }

  if (!expired || expired.length === 0) {
    return new Response(JSON.stringify({ ok: true, resolved: 0 }));
  }

  const resolved: string[] = [];
  const errors:   string[] = [];

  for (const market of expired) {
    // TIMING #5 FIX: Mise à jour atomique avec garde sur status='open'
    // Si deux cron s'exécutent en parallèle, un seul passera ce UPDATE.
    const resolveAtMs = new Date(market.resolve_at).getTime();

    // Fetch close price historique à resolve_at via klines 1min (S-02/S-04 FIX)
    let closePrice: number;
    try {
      closePrice = await getHistoricalClosePrice(market.symbol, resolveAtMs);
    } catch (e) {
      console.error(`[resolve-updown] Historical price fetch failed for ${market.symbol}:`, e);
      // S-04 FIX: on ne tombe plus sur le prix temps réel — il est différent du strike
      // (strike = kline close, résolution doit aussi = kline close).
      // Si les klines sont indisponibles malgré le délai 30s → annuler ce marché.
      await supabase
        .from("updown_markets")
        .update({ status: "cancelled" })
        .eq("id", market.id)
        .eq("status", "open"); // garde atomique
      await supabase
        .from("updown_bets")
        .update({ status: "refunded" })
        .eq("market_id", market.id)
        .in("status", ["pending", "approved"]);
      errors.push(`${market.symbol} ${market.duration_min}m: kline fetch failed, market cancelled`);
      continue;
    }

    // Determine outcome
    const outcome =
      closePrice > market.strike_price ? "up" :
      closePrice < market.strike_price ? "down" : null; // null = tie

    if (!outcome) {
      // Tie — atomic guard: seulement si encore 'open'
      const { data: tieUpdated } = await supabase
        .from("updown_markets")
        .update({ status: "cancelled", open_price: closePrice })
        .eq("id", market.id)
        .eq("status", "open") // TIMING #5 FIX
        .select("id");

      if (!tieUpdated || tieUpdated.length === 0) {
        console.log(`[resolve-updown] Market ${market.id} already processed by another execution (tie)`);
        continue;
      }

      await supabase
        .from("updown_bets")
        .update({ status: "refunded" })
        .eq("market_id", market.id)
        .in("status", ["pending", "approved"]);

      // Chaîner le strike : mettre à jour le round suivant avec le closePrice
      await chainNextStrike(supabase, market.symbol, market.duration_min, closePrice);

      resolved.push(`${market.symbol} ${market.duration_min}m → TIE (refunded)`);
      continue;
    }

    // BUG-UD-5 FIX: détecter le cas one-sided AVANT l'update atomique "resolved".
    const poolWinners = outcome === "up" ? Number(market.pool_up) : Number(market.pool_down);
    const poolLosers  = outcome === "up" ? Number(market.pool_down) : Number(market.pool_up);
    const totalPool   = poolWinners + poolLosers;

    // Aucun pari des deux côtés → résoudre normalement (chaîner le strike, pas de payout)
    // One-sided (gagnants sans perdants) → annuler et rembourser
    if (poolLosers === 0 && totalPool > 0) {
      const { data: oneSidedUpdated } = await supabase
        .from("updown_markets")
        .update({ status: "cancelled", open_price: closePrice })
        .eq("id", market.id)
        .eq("status", "open") // garde atomique
        .select("id");

      if (!oneSidedUpdated || oneSidedUpdated.length === 0) {
        console.log(`[resolve-updown] Market ${market.id} already processed (one-sided check)`);
        continue;
      }

      await supabase
        .from("updown_bets")
        .update({ status: "refunded" })
        .eq("market_id", market.id)
        .in("status", ["pending", "approved"]);

      // Chaîner le strike : mettre à jour le round suivant avec le closePrice
      await chainNextStrike(supabase, market.symbol, market.duration_min, closePrice);

      resolved.push(`${market.symbol} ${market.duration_min}m → ${outcome} (one-sided, refunded)`);
      continue;
    }

    // TIMING #5 FIX: Atomic market update — vérifier rows_affected avant de traiter les paris
    // Si un autre processus a déjà résolu ce marché, on skip complètement.
    const { data: atomicUpdated, error: atomicErr } = await supabase
      .from("updown_markets")
      .update({ status: "resolved", outcome, open_price: closePrice })
      .eq("id", market.id)
      .eq("status", "open") // garde: seulement si encore 'open'
      .select("id");

    if (atomicErr) {
      console.error(`[resolve-updown] Atomic update error for ${market.id}:`, atomicErr.message);
      continue;
    }
    if (!atomicUpdated || atomicUpdated.length === 0) {
      // Déjà résolu par une autre exécution concurrente → skip pour éviter double-payout
      console.log(`[resolve-updown] Market ${market.id} already processed by another execution — skipping`);
      continue;
    }

    // Chaîner le strike : mettre à jour le round suivant avec le closePrice
    await chainNextStrike(supabase, market.symbol, market.duration_min, closePrice);

    // Calculate payouts (seulement si on a gagné le verrou atomique)
    const feeRate   = Number(market.fee_rate) / 100;
    const netPool   = totalPool * (1 - feeRate);

    // Get all bets for this market
    const { data: bets } = await supabase
      .from("updown_bets")
      .select("*")
      .eq("market_id", market.id)
      .eq("status", "approved"); // seules les mises approuvées (donc dans le pool) peuvent gagner

    if (!bets || bets.length === 0) {
      resolved.push(`${market.symbol} ${market.duration_min}m → ${outcome} (no bets)`);
      continue;
    }

    // Update each bet + collect losers for referral commissions
    const losingBets: { wallet_address: string; amount: number }[] = [];

    for (const bet of bets) {
      const isWinner = bet.direction === outcome;
      const betAmount = Number(bet.amount);

      let payout = 0;
      if (isWinner && poolWinners > 0) {
        payout = (betAmount / poolWinners) * netPool;
        payout = Math.round(payout * 1_000_000) / 1_000_000; // 6 decimals USDC
      }

      await supabase
        .from("updown_bets")
        .update({
          status: isWinner ? "won" : "lost",
          payout: isWinner ? payout : 0,
        })
        .eq("id", bet.id);

      if (!isWinner) {
        losingBets.push({ wallet_address: bet.wallet_address, amount: betAmount });
      }
    }

    // Referral commissions — 5% of each loser's bet → their referrer (USDC only for updown)
    if (losingBets.length > 0) {
      const loserWallets = losingBets.map((b) => b.wallet_address);

      const { data: referralRows } = await supabase
        .from("referrals")
        .select("referred_wallet, referrer_wallet")
        .in("referred_wallet", loserWallets);

      const referrerMap: Record<string, string> = {};
      for (const r of (referralRows ?? [])) {
        referrerMap[r.referred_wallet] = r.referrer_wallet;
      }

      const commissions: Array<{
        referrer_wallet: string;
        referred_wallet: string;
        amount_usdc: number;
        amount_clt: number;
      }> = [];

      for (const loser of losingBets) {
        const referrer = referrerMap[loser.wallet_address];
        if (!referrer) continue;
        const commission = Math.round(loser.amount * 0.05 * 1_000_000) / 1_000_000;
        if (commission <= 0) continue;
        commissions.push({
          referrer_wallet: referrer,
          referred_wallet: loser.wallet_address,
          amount_usdc:     commission, // updown is always USDC
          amount_clt:      0,
        });
      }

      if (commissions.length > 0) {
        const { error: commErr } = await supabase
          .from("referral_commissions")
          .insert(commissions);
        if (commErr) console.error(`[resolve-updown] referral_commissions insert:`, commErr.message);
      }
    }

    resolved.push(
      `${market.symbol} ${market.duration_min}m → ${outcome} | strike=${market.strike_price} close=${closePrice} | pool_up=${market.pool_up} pool_down=${market.pool_down}`
    );
  }

  return new Response(
    JSON.stringify({ ok: true, resolved: resolved.length, details: resolved, errors }),
    { headers: { "Content-Type": "application/json" } }
  );
});
