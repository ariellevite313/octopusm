-- Packs Omero : ouverture d'un pack payé en Omero (ou gratuit une fois par 24 h), gain en Omero selon la rareté tirée.

-- 1. Types de mouvements Omero (remet aussi weekly_box, perdu par des migrations plus récentes)
ALTER TABLE public.octo_transactions DROP CONSTRAINT IF EXISTS octo_transactions_type_check;
ALTER TABLE public.octo_transactions ADD CONSTRAINT octo_transactions_type_check
  CHECK (type IN ('bet', 'task', 'referral', 'launch', 'swap', 'tip', 'tip_sent', 'community', 'welcome', 'boost', 'cosmetic', 'weekly_box', 'pack')) NOT VALID;

-- 2. Historique des ouvertures (onglet « My cards »)
CREATE TABLE IF NOT EXISTS public.pack_openings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet     text NOT NULL,
  pack       text NOT NULL,
  cost       integer NOT NULL,
  rarity     text NOT NULL,
  reward     integer NOT NULL,
  roll       integer NOT NULL,
  free       boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pack_openings_wallet_idx ON public.pack_openings (wallet, created_at DESC);
ALTER TABLE public.pack_openings ENABLE ROW LEVEL SECURITY;

-- 3. Ouverture : verrou par wallet, solde vérifié, débit, gain et historique dans une seule transaction
CREATE OR REPLACE FUNCTION public.open_omero_pack(p_wallet text, p_pack text, p_cost integer, p_rarity text, p_reward integer, p_roll integer, p_free boolean, p_free_need integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_balance numeric;
  v_earned  numeric;
BEGIN
  IF p_cost < 0 OR p_reward < 0 THEN RETURN jsonb_build_object('error', 'invalid'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('omero_pack:' || lower(p_wallet)));
  SELECT coalesce(sum(amount), 0) INTO v_balance FROM octo_transactions WHERE same_wallet(wallet_address, p_wallet);
  IF p_free THEN
    IF EXISTS (SELECT 1 FROM pack_openings WHERE same_wallet(wallet, p_wallet) AND free AND created_at > now() - interval '24 hours') THEN
      RETURN jsonb_build_object('error', 'free_used');
    END IF;
    SELECT coalesce(max(total_octo), 0) INTO v_earned FROM leaderboard_octo WHERE same_wallet(wallet_address, p_wallet);
    IF v_earned < p_free_need THEN RETURN jsonb_build_object('error', 'free_locked'); END IF;
  ELSIF v_balance < p_cost THEN
    RETURN jsonb_build_object('error', 'insufficient_balance');
  END IF;

  IF NOT p_free AND p_cost > 0 THEN
    INSERT INTO octo_transactions (wallet_address, type, amount, label) VALUES (p_wallet, 'pack', -p_cost, 'pack:' || p_pack);
  END IF;
  IF p_reward > 0 THEN
    INSERT INTO octo_transactions (wallet_address, type, amount, label) VALUES (p_wallet, 'pack', p_reward, 'pack_win:' || p_pack || ':' || p_rarity);
  END IF;
  INSERT INTO pack_openings (wallet, pack, cost, rarity, reward, roll, free)
    VALUES (p_wallet, p_pack, CASE WHEN p_free THEN 0 ELSE p_cost END, p_rarity, p_reward, p_roll, p_free);
  RETURN jsonb_build_object('ok', true, 'balance', v_balance - (CASE WHEN p_free THEN 0 ELSE p_cost END) + p_reward);
END $$;
REVOKE ALL ON FUNCTION public.open_omero_pack(text, text, integer, text, integer, integer, boolean, integer) FROM public, anon, authenticated;
