-- Lancer une collection NFT sur OM, étape par étape : nom, nombre fixe de NFT (jamais modifiable, 10 000 au plus),
-- description, logo et bannière ; puis le créateur ajoute ses NFT quand il veut (un par un ou 10 à la fois) jusqu'au maximum.
-- Idempotent.
CREATE TABLE IF NOT EXISTS public.nft_launches (
  collection   text        PRIMARY KEY,                -- adresse de la collection (Metaplex Core)
  creator      text        NOT NULL,
  name         text        NOT NULL,
  description  text        NOT NULL DEFAULT '',
  image        text,
  banner       text,
  uri          text        NOT NULL,
  max_supply   integer     NOT NULL CHECK (max_supply BETWEEN 1 AND 10000),
  minted       integer     NOT NULL DEFAULT 0 CHECK (minted >= 0),
  reserved     integer     NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  royalty_bps  integer     NOT NULL DEFAULT 0,
  sig          text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (minted + reserved <= max_supply)
);
CREATE INDEX IF NOT EXISTS idx_nft_launches_creator ON public.nft_launches (creator, created_at DESC);
ALTER TABLE public.nft_launches ENABLE ROW LEVEL SECURITY;

-- Le nombre maximum ne change jamais
CREATE OR REPLACE FUNCTION public.nft_launches_lock_supply() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.max_supply <> OLD.max_supply THEN RAISE EXCEPTION 'max_supply is fixed'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nft_launches_lock_supply ON public.nft_launches;
CREATE TRIGGER nft_launches_lock_supply BEFORE UPDATE ON public.nft_launches FOR EACH ROW EXECUTE FUNCTION public.nft_launches_lock_supply();

-- Réserve n places (avant de préparer les transactions) : refusé si on dépasserait le maximum
CREATE OR REPLACE FUNCTION public.nft_launch_reserve(p_collection text, p_creator text, p_n integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok integer;
BEGIN
  IF p_n IS NULL OR p_n < 1 OR p_n > 10 THEN RETURN false; END IF;
  UPDATE nft_launches SET reserved = reserved + p_n
   WHERE collection = p_collection AND creator = p_creator AND minted + reserved + p_n <= max_supply;
  GET DIAGNOSTICS ok = ROW_COUNT;
  RETURN ok = 1;
END $$;

-- Une place réservée devient un NFT créé (p_ok) ou est rendue (transaction échouée ou expirée)
CREATE OR REPLACE FUNCTION public.nft_launch_settle(p_collection text, p_ok boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_ok THEN
    UPDATE nft_launches SET minted = minted + 1, reserved = greatest(reserved - 1, 0) WHERE collection = p_collection;
  ELSE
    UPDATE nft_launches SET reserved = greatest(reserved - 1, 0) WHERE collection = p_collection;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.nft_launch_reserve(text, text, integer) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.nft_launch_settle(text, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nft_launch_reserve(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.nft_launch_settle(text, boolean) TO service_role;

-- NFT d'une collection : numéro de série et caractéristiques
ALTER TABLE public.nft_created ADD COLUMN IF NOT EXISTS collection text;
ALTER TABLE public.nft_created ADD COLUMN IF NOT EXISTS serial integer;
ALTER TABLE public.nft_created ADD COLUMN IF NOT EXISTS attributes jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS nft_created_collection_serial ON public.nft_created (collection, serial) WHERE collection IS NOT NULL AND serial IS NOT NULL;

-- Nouvelle transaction préparée : la création de la collection
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.nft_pending'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%kind%' LOOP
    EXECUTE format('ALTER TABLE public.nft_pending DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.nft_pending ADD CONSTRAINT nft_pending_kind_check CHECK (kind IN ('list', 'cancel', 'buy', 'mint', 'collection'));
