-- Cashback en $WARREN : 10 % des frais d'OM sur chaque trade, cumulés puis envoyés automatiquement en $WARREN.
CREATE TABLE IF NOT EXISTS public.warren_cashback (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_id         text NOT NULL UNIQUE,
  wallet        text NOT NULL,
  volume_usd    numeric NOT NULL DEFAULT 0,
  fee_usd       numeric NOT NULL DEFAULT 0,
  cashback_usd  numeric NOT NULL DEFAULT 0,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  warren_amount numeric,
  payout_sig    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  paid_at       timestamptz
);
CREATE INDEX IF NOT EXISTS warren_cashback_wallet_idx ON public.warren_cashback (wallet, status);
CREATE INDEX IF NOT EXISTS warren_cashback_pending_idx ON public.warren_cashback (status) WHERE status = 'pending';
ALTER TABLE public.warren_cashback ENABLE ROW LEVEL SECURITY;
