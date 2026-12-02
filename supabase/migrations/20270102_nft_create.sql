-- Créer son propre NFT sur OM (Core) : stockage public des images et métadonnées, transaction « mint ».
-- Idempotent.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('nft-media', 'nft-media', true, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/json'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- La contrainte de la colonne « kind » porte le nom donné par Postgres : on retire toute contrainte CHECK sur kind puis on remet la liste
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.nft_pending'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%kind%' LOOP
    EXECUTE format('ALTER TABLE public.nft_pending DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.nft_pending ADD CONSTRAINT nft_pending_kind_check CHECK (kind IN ('list', 'cancel', 'buy', 'mint'));

-- NFT créés sur OM
CREATE TABLE IF NOT EXISTS public.nft_created (
  mint        text        PRIMARY KEY,
  creator     text        NOT NULL,
  name        text        NOT NULL,
  image       text        NOT NULL,
  uri         text        NOT NULL,
  royalty_bps integer     NOT NULL DEFAULT 0,
  sig         text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nft_created_creator ON public.nft_created (creator, created_at DESC);
ALTER TABLE public.nft_created ENABLE ROW LEVEL SECURITY;
