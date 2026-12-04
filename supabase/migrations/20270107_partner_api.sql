-- API pour les développeurs (intégrateurs) : clés, swaps faits par leur app (40 % des 0,3 % pour eux, payés dans
-- la transaction), lancements de tokens avec leurs propres frais, et webhooks. Service role uniquement. Idempotent.
CREATE TABLE IF NOT EXISTS public.partners (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner           text        NOT NULL,                 -- wallet OM de la personne qui a créé la clé
  name            text        NOT NULL,
  website         text,
  payout_wallet   text        NOT NULL,                 -- wallet Solana qui reçoit la part des frais
  key_hash        text        NOT NULL UNIQUE,          -- sha256 de la clé (la clé n'est montrée qu'une fois)
  key_prefix      text        NOT NULL,
  status          text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
  webhook_url     text,
  webhook_secret  text,
  webhook_events  text[]      NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz
);
CREATE INDEX IF NOT EXISTS partners_owner ON public.partners (owner);
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

-- Swaps préparés pour une app partenaire (la signature est ajoutée quand l'app l'envoie par OM)
CREATE TABLE IF NOT EXISTS public.partner_swaps (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id  uuid        NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  taker       text        NOT NULL,
  input_mint  text        NOT NULL,
  output_mint text        NOT NULL,
  amount      text        NOT NULL,
  fee_mint    text,
  partner_bps integer     NOT NULL DEFAULT 0,
  signature   text        UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_swaps_partner ON public.partner_swaps (partner_id, created_at DESC);
ALTER TABLE public.partner_swaps ENABLE ROW LEVEL SECURITY;

-- Lancements faits depuis une app partenaire (frais du partenaire en plus, jamais pris sur ceux d'OM)
CREATE TABLE IF NOT EXISTS public.partner_launches (
  token_id        uuid        PRIMARY KEY,
  partner_id      uuid        NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  partner_fee_sol numeric     NOT NULL DEFAULT 0,
  fee_signature   text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.partner_launches ENABLE ROW LEVEL SECURITY;

-- Webhooks à livrer (nouvelles tentatives avec attente croissante)
CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id  uuid        NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  event       text        NOT NULL,
  payload     jsonb       NOT NULL,
  status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts    integer     NOT NULL DEFAULT 0,
  next_at     timestamptz NOT NULL DEFAULT now(),
  last_error  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhook_deliveries_due ON public.webhook_deliveries (status, next_at);
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;

-- Prédictions faites depuis une app partenaire : à la résolution, 40 % de la commission d'OM sur ces mises
-- est créditée au wallet du partenaire (au prorata de leurs mises), comme une commission retirable.
CREATE TABLE IF NOT EXISTS public.partner_bets (
  market_id   uuid        NOT NULL,
  bettor      text        NOT NULL,
  partner_id  uuid        NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (market_id, bettor)
);
ALTER TABLE public.partner_bets ENABLE ROW LEVEL SECURITY;
