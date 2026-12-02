-- Marché NFT d'OM (Solana) : ventes, offres sans blocage d'argent, likes, signalements.
-- Idempotent. Tables lues et écrites seulement par le serveur (clé service) : RLS activé, aucune règle publique.

-- 1. Annonces : le NFT reste dans le wallet du vendeur, la clé du marché a seulement le droit de le transférer
CREATE TABLE IF NOT EXISTS public.nft_listings (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mint            text        NOT NULL,
  seller          text        NOT NULL,
  price           numeric     NOT NULL CHECK (price > 0),
  currency        text        NOT NULL CHECK (currency IN ('SOL', 'USDC')),
  standard        text        NOT NULL CHECK (standard IN ('nft', 'core')),
  name            text,
  image           text,
  collection      text,
  collection_name text,
  reserved_for    text,                -- offre acceptée : seul cet acheteur peut acheter
  reserved_until  timestamptz,
  status          text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled', 'stale', 'hidden')),
  buyer           text,
  sold_sig        text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_nft_listing_active ON public.nft_listings (mint) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_nft_listings_status ON public.nft_listings (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nft_listings_collection ON public.nft_listings (collection, status);
CREATE INDEX IF NOT EXISTS idx_nft_listings_seller ON public.nft_listings (seller, status);
ALTER TABLE public.nft_listings ENABLE ROW LEVEL SECURITY;

-- 2. Offres : rien n'est bloqué ; si le vendeur accepte, l'acheteur confirme et paie
CREATE TABLE IF NOT EXISTS public.nft_offers (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mint        text        NOT NULL,
  buyer       text        NOT NULL,
  owner       text,
  price       numeric     NOT NULL CHECK (price > 0),
  currency    text        NOT NULL CHECK (currency IN ('SOL', 'USDC')),
  status      text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'filled', 'cancelled', 'declined', 'expired')),
  listing_id  uuid,
  expires_at  timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nft_offers_mint ON public.nft_offers (mint, status);
CREATE INDEX IF NOT EXISTS idx_nft_offers_buyer ON public.nft_offers (buyer, status);
CREATE INDEX IF NOT EXISTS idx_nft_offers_owner ON public.nft_offers (owner, status);
ALTER TABLE public.nft_offers ENABLE ROW LEVEL SECURITY;

-- 3. Ventes faites sur OM
CREATE TABLE IF NOT EXISTS public.nft_sales (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mint        text        NOT NULL,
  listing_id  uuid,
  seller      text        NOT NULL,
  buyer       text        NOT NULL,
  price       numeric     NOT NULL,
  currency    text        NOT NULL,
  fee         numeric     NOT NULL DEFAULT 0,
  royalty     numeric     NOT NULL DEFAULT 0,
  collection  text,
  name        text,
  image       text,
  sig         text        NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nft_sales_mint ON public.nft_sales (mint, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nft_sales_collection ON public.nft_sales (collection, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nft_sales_at ON public.nft_sales (created_at DESC);
ALTER TABLE public.nft_sales ENABLE ROW LEVEL SECURITY;

-- 4. Transactions préparées par le serveur, en attente de la signature du wallet (gardées quelques minutes)
CREATE TABLE IF NOT EXISTS public.nft_pending (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text        NOT NULL CHECK (kind IN ('list', 'cancel', 'buy')),
  wallet      text        NOT NULL,
  mint        text        NOT NULL,
  payload     jsonb       NOT NULL DEFAULT '{}'::jsonb,
  tx          text        NOT NULL,
  used        boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nft_pending_at ON public.nft_pending (created_at);
ALTER TABLE public.nft_pending ENABLE ROW LEVEL SECURITY;

-- 5. Likes
CREATE TABLE IF NOT EXISTS public.nft_likes (
  mint        text        NOT NULL,
  wallet      text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mint, wallet)
);
ALTER TABLE public.nft_likes ENABLE ROW LEVEL SECURITY;

-- 6. Signalements
CREATE TABLE IF NOT EXISTS public.nft_reports (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mint        text        NOT NULL,
  listing_id  uuid,
  reporter    text        NOT NULL,
  reason      text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nft_report_once UNIQUE (mint, reporter)
);
ALTER TABLE public.nft_reports ENABLE ROW LEVEL SECURITY;

-- 7. Notifications NFT (offre reçue, offre acceptée, NFT vendu)
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('follow', 'mention', 'reply', 'like', 'repost', 'quote', 'reply_like', 'reply_reply', 'tip', 'chill',
                  'weekly_box', 'ambassador', 'price_alert', 'wallet_trade', 'rug_alert', 'referral_gain', 'referral_recap', 'app_review',
                  'nft'));
