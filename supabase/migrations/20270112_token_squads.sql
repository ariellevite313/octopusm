-- Squads autour d'un token (hors hackathon) : n'importe qui en crée une pour 10 000 Omero en détenant au moins 10 $ du token
-- (l'admin : gratuit, sans token). On la rejoint avec au moins 1 $ du token ; qui vend tout quitte la squad,
-- et un créateur qui vend tout perd le contrôle (il passe au plus gros détenteur).

ALTER TABLE public.octo_transactions DROP CONSTRAINT IF EXISTS octo_transactions_type_check;
ALTER TABLE public.octo_transactions ADD CONSTRAINT octo_transactions_type_check
  CHECK (type IN ('bet', 'task', 'referral', 'launch', 'swap', 'tip', 'tip_sent', 'community', 'welcome', 'boost', 'cosmetic', 'weekly_box', 'pack', 'squad')) NOT VALID;

CREATE TABLE IF NOT EXISTS public.squads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  name_key    text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  chain       text NOT NULL DEFAULT 'solana',
  mint        text NOT NULL,
  symbol      text,
  logo_url    text,
  creator     text,
  official    boolean NOT NULL DEFAULT false,
  hidden      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS squads_mint_idx ON public.squads (mint);
ALTER TABLE public.squads ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.squad_members (
  squad_id   uuid NOT NULL REFERENCES public.squads (id) ON DELETE CASCADE,
  wallet     text NOT NULL,
  held_usd   numeric NOT NULL DEFAULT 0,
  checked_at timestamptz NOT NULL DEFAULT now(),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (squad_id, wallet)
);
CREATE INDEX IF NOT EXISTS squad_members_wallet_idx ON public.squad_members (wallet);
ALTER TABLE public.squad_members ENABLE ROW LEVEL SECURITY;

-- Squad (token) affichée à côté du nom sur le profil
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS profile_token_squad uuid;

-- Création : verrou par wallet, nom libre, solde Omero vérifié, débit, squad et premier membre en une transaction
CREATE OR REPLACE FUNCTION public.create_token_squad(p_wallet text, p_name text, p_desc text, p_mint text, p_symbol text, p_logo text, p_cost integer, p_held_usd numeric, p_official boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_balance numeric;
  v_id uuid;
BEGIN
  IF p_cost < 0 THEN RETURN jsonb_build_object('error', 'invalid'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('squad_create:' || lower(p_wallet)));
  IF EXISTS (SELECT 1 FROM squads WHERE name_key = lower(trim(p_name))) THEN RETURN jsonb_build_object('error', 'name_taken'); END IF;
  SELECT coalesce(sum(amount), 0) INTO v_balance FROM octo_transactions WHERE same_wallet(wallet_address, p_wallet);
  IF v_balance < p_cost THEN RETURN jsonb_build_object('error', 'insufficient_balance'); END IF;
  IF p_cost > 0 THEN
    INSERT INTO octo_transactions (wallet_address, type, amount, label) VALUES (p_wallet, 'squad', -p_cost, 'squad:' || lower(trim(p_name)));
  END IF;
  INSERT INTO squads (name, name_key, description, mint, symbol, logo_url, creator, official)
    VALUES (trim(p_name), lower(trim(p_name)), coalesce(p_desc, ''), p_mint, p_symbol, p_logo, p_wallet, coalesce(p_official, false)) RETURNING id INTO v_id;
  INSERT INTO squad_members (squad_id, wallet, held_usd) VALUES (v_id, p_wallet, p_held_usd);
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END $$;
REVOKE ALL ON FUNCTION public.create_token_squad(text, text, text, text, text, text, integer, numeric, boolean) FROM public, anon, authenticated;
