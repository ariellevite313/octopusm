-- Collections NFT sur OM : animation d'avatar choisie par l'autorité de la collection, collection sur les offres.
-- Idempotent.
CREATE TABLE IF NOT EXISTS public.nft_collections (
  collection  text        PRIMARY KEY,
  anim        text,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.nft_collections ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.nft_offers ADD COLUMN IF NOT EXISTS collection text;
CREATE INDEX IF NOT EXISTS idx_nft_offers_collection ON public.nft_offers (collection, status);
