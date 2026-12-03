-- Règles d'une collection NFT fixées par son autorité :
--  - token de paiement (en plus de SOL et USDC) ;
--  - prix plancher en SOL qui monte chaque année (growth_pct, composé depuis floor_start) : aucune vente en dessous sur OM.
-- Le plancher et la hausse ne peuvent que monter (protection des détenteurs). Idempotent.
CREATE TABLE IF NOT EXISTS public.nft_collection_rules (
  collection    text        PRIMARY KEY,
  pay_mint      text,
  pay_symbol    text,
  floor_sol     numeric     CHECK (floor_sol IS NULL OR floor_sol > 0),
  growth_pct    numeric     NOT NULL DEFAULT 0 CHECK (growth_pct >= 0 AND growth_pct <= 100),
  floor_start   timestamptz NOT NULL DEFAULT now(),
  updated_by    text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.nft_collection_rules ENABLE ROW LEVEL SECURITY;  -- service role uniquement

-- Les ventes peuvent se faire dans le token de la collection (son adresse) en plus de SOL et USDC
ALTER TABLE public.nft_listings DROP CONSTRAINT IF EXISTS nft_listings_currency_check;
DO $$ BEGIN
  ALTER TABLE public.nft_listings ADD CONSTRAINT nft_listings_currency_ok CHECK (currency IN ('SOL', 'USDC') OR currency ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
