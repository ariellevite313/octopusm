-- Infos sur le dev d'un token (créateur, ce qu'il détient encore, tokens lancés et migrés) pour les filtres du Terminal,
-- et OMUSD (stablecoin d'OM) accepté pour les ventes de NFT dès qu'il existe. Idempotent.
CREATE TABLE IF NOT EXISTS public.token_devs (
  mint        text        PRIMARY KEY,
  dev         text,
  launched    integer,
  migrated    integer,
  checked_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS token_devs_dev ON public.token_devs (dev);
ALTER TABLE public.token_devs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.token_wallet_stats ADD COLUMN IF NOT EXISTS dev text;
ALTER TABLE public.token_wallet_stats ADD COLUMN IF NOT EXISTS dev_hold_pct numeric;
ALTER TABLE public.token_wallet_stats ADD COLUMN IF NOT EXISTS dev_launched integer;
ALTER TABLE public.token_wallet_stats ADD COLUMN IF NOT EXISTS dev_migrated integer;

ALTER TABLE public.nft_listings DROP CONSTRAINT IF EXISTS nft_listings_currency_ok;
ALTER TABLE public.nft_listings ADD CONSTRAINT nft_listings_currency_ok CHECK (currency IN ('SOL', 'USDC', 'OMUSD') OR currency ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');
DO $$ BEGIN
  ALTER TABLE public.nft_offers DROP CONSTRAINT IF EXISTS nft_offers_currency_check;
  ALTER TABLE public.nft_offers ADD CONSTRAINT nft_offers_currency_ok CHECK (currency IN ('SOL', 'USDC', 'OMUSD'));
EXCEPTION WHEN undefined_table OR undefined_column THEN NULL; END $$;
