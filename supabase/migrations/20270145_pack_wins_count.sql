-- Les packs jouent sur le total Omero (classement, niveaux, profil) : un gain l'augmente, un pack payé le baisse (jamais sous 0).
CREATE OR REPLACE FUNCTION public.open_omero_pack(p_wallet text, p_pack text, p_cost integer, p_rarity text, p_reward integer, p_roll integer, p_free boolean, p_free_need integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_balance numeric;
  v_earned  numeric;
  v_lb      text;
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
    UPDATE leaderboard_octo SET total_octo = GREATEST(0, total_octo - p_cost), updated_at = now()
      WHERE wallet_address = (SELECT wallet_address FROM leaderboard_octo WHERE same_wallet(wallet_address, p_wallet) ORDER BY total_octo DESC LIMIT 1);
  END IF;
  IF p_reward > 0 THEN
    INSERT INTO octo_transactions (wallet_address, type, amount, label) VALUES (p_wallet, 'pack', p_reward, 'pack_win:' || p_pack || ':' || p_rarity);
    -- Gagné : ajouté au total
    SELECT wallet_address INTO v_lb FROM leaderboard_octo WHERE same_wallet(wallet_address, p_wallet) ORDER BY total_octo DESC LIMIT 1;
    PERFORM add_leaderboard_octo(coalesce(v_lb, p_wallet), p_reward);
  END IF;
  INSERT INTO pack_openings (wallet, pack, cost, rarity, reward, roll, free)
    VALUES (p_wallet, p_pack, CASE WHEN p_free THEN 0 ELSE p_cost END, p_rarity, p_reward, p_roll, p_free);
  RETURN jsonb_build_object('ok', true, 'balance', v_balance - (CASE WHEN p_free THEN 0 ELSE p_cost END) + p_reward);
END $$;
REVOKE ALL ON FUNCTION public.open_omero_pack(text, text, integer, text, integer, integer, boolean, integer) FROM public, anon, authenticated;

-- Rattrapage des packs passés (gains moins coûts), une seule fois
CREATE TABLE IF NOT EXISTS public.schema_marks (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.schema_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schema_marks FROM anon, authenticated;
DO $$
DECLARE r record; v_lb text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.schema_marks WHERE name = 'pack_wins_backfill') THEN RETURN; END IF;
  FOR r IN SELECT wallet, sum(reward) - sum(cost) AS total FROM public.pack_openings GROUP BY wallet LOOP
    SELECT wallet_address INTO v_lb FROM public.leaderboard_octo WHERE same_wallet(wallet_address, r.wallet) ORDER BY total_octo DESC LIMIT 1;
    IF r.total >= 0 THEN
      PERFORM public.add_leaderboard_octo(coalesce(v_lb, r.wallet), r.total);
    ELSIF v_lb IS NOT NULL THEN
      UPDATE public.leaderboard_octo SET total_octo = GREATEST(0, total_octo + r.total), updated_at = now() WHERE wallet_address = v_lb;
    END IF;
  END LOOP;
  INSERT INTO public.schema_marks (name) VALUES ('pack_wins_backfill');
END $$;
