-- Filtres du Terminal gardés par wallet (pour les retrouver sur tous les appareils et pour Janus),
-- et réglages de trading de Janus (le wallet de l'IA).
CREATE TABLE IF NOT EXISTS public.terminal_filters (
  wallet      text PRIMARY KEY,
  filters     jsonb NOT NULL DEFAULT '{}'::jsonb,
  presets     jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.terminal_filters ENABLE ROW LEVEL SECURITY;  -- service role uniquement

-- Janus : n'acheter que les tokens qui passent les filtres de l'humain, montant et glissement par défaut,
-- prise de profit et stop loss posés automatiquement après chaque achat (en %)
ALTER TABLE public.agent_wallets ADD COLUMN IF NOT EXISTS follow_filters boolean NOT NULL DEFAULT false;
ALTER TABLE public.agent_wallets ADD COLUMN IF NOT EXISTS buy_sol numeric CHECK (buy_sol IS NULL OR (buy_sol > 0 AND buy_sol <= 1000));
ALTER TABLE public.agent_wallets ADD COLUMN IF NOT EXISTS slippage_bps integer CHECK (slippage_bps IS NULL OR (slippage_bps >= 10 AND slippage_bps <= 1000));
ALTER TABLE public.agent_wallets ADD COLUMN IF NOT EXISTS tp_pct numeric CHECK (tp_pct IS NULL OR (tp_pct > 0 AND tp_pct <= 10000));
ALTER TABLE public.agent_wallets ADD COLUMN IF NOT EXISTS sl_pct numeric CHECK (sl_pct IS NULL OR (sl_pct > 0 AND sl_pct < 100));
