-- Suivi des wallets fait par OM (sans service payant) :
--  - wallet_trades : achats et ventes vus sur les tokens du Terminal (GeckoTerminal) ;
--  - smart_wallets : wallets qui gagnent, calculés à partir de ces trades (7 jours) ;
--  - token_wallet_stats : par token, nombre de KOLs, de smart money et d'acheteurs sur 24 h, part des 10 plus gros holders.
-- Service role uniquement. Idempotent.
CREATE TABLE IF NOT EXISTS public.wallet_trades (
  tx         text        NOT NULL,
  wallet     text        NOT NULL,
  mint       text        NOT NULL,
  side       text        NOT NULL CHECK (side IN ('buy', 'sell')),
  usd        numeric     NOT NULL DEFAULT 0,
  ts         timestamptz NOT NULL,
  PRIMARY KEY (tx, wallet, mint)
);
CREATE INDEX IF NOT EXISTS wallet_trades_mint_ts ON public.wallet_trades (mint, ts DESC);
CREATE INDEX IF NOT EXISTS wallet_trades_wallet_ts ON public.wallet_trades (wallet, ts DESC);
CREATE INDEX IF NOT EXISTS wallet_trades_ts ON public.wallet_trades (ts);
ALTER TABLE public.wallet_trades ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.smart_wallets (
  wallet      text        PRIMARY KEY,
  pnl_7d      numeric     NOT NULL,
  tokens      integer     NOT NULL,
  win_rate    numeric     NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.smart_wallets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.token_wallet_stats (
  mint        text        PRIMARY KEY,
  kols_24h    integer     NOT NULL DEFAULT 0,
  smart_24h   integer     NOT NULL DEFAULT 0,
  buyers_24h  integer     NOT NULL DEFAULT 0,
  top10_pct   numeric,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.token_wallet_stats ENABLE ROW LEVEL SECURITY;

-- Wallets qui gagnent sur 7 jours : au moins 3 tokens vendus, gain réalisé d'au moins 500 $, au moins 50 % de tokens gagnants
CREATE OR REPLACE FUNCTION public.refresh_smart_wallets() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  WITH per AS (
    SELECT wallet, mint,
           sum(CASE WHEN side = 'sell' THEN usd ELSE 0 END) AS sold,
           sum(CASE WHEN side = 'buy' THEN usd ELSE 0 END) AS bought
    FROM public.wallet_trades WHERE ts > now() - interval '7 days'
    GROUP BY wallet, mint
    HAVING sum(CASE WHEN side = 'sell' THEN usd ELSE 0 END) > 0 AND sum(CASE WHEN side = 'buy' THEN usd ELSE 0 END) > 0
  ), agg AS (
    SELECT wallet, sum(sold - bought) AS pnl, count(*) AS tokens, avg(CASE WHEN sold > bought THEN 1.0 ELSE 0.0 END) AS wr
    FROM per GROUP BY wallet
  )
  INSERT INTO public.smart_wallets (wallet, pnl_7d, tokens, win_rate, updated_at)
  SELECT wallet, pnl, tokens, wr, now() FROM agg WHERE tokens >= 3 AND pnl >= 500 AND wr >= 0.5
  ON CONFLICT (wallet) DO UPDATE SET pnl_7d = EXCLUDED.pnl_7d, tokens = EXCLUDED.tokens, win_rate = EXCLUDED.win_rate, updated_at = now();
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM public.smart_wallets WHERE updated_at < now() - interval '2 hours';
  DELETE FROM public.wallet_trades WHERE ts < now() - interval '8 days';
  RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public.refresh_smart_wallets() FROM public, anon, authenticated;
