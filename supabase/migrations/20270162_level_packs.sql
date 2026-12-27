-- Pack offert à chaque niveau de gains atteint : le pack est tiré au sort par le serveur, une seule fois par niveau.
-- Peut être relancé sans effet.
CREATE TABLE IF NOT EXISTS public.pack_gifts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet     text NOT NULL,
  level      int  NOT NULL CHECK (level BETWEEN 0 AND 15),
  pack       text NOT NULL CHECK (pack IN ('starter', 'rookie', 'elite', 'master', 'gold', 'legendary')),
  opened_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wallet, level)
);
CREATE INDEX IF NOT EXISTS pack_gifts_wallet_idx ON public.pack_gifts (wallet) WHERE opened_at IS NULL;
ALTER TABLE public.pack_gifts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pack_gifts FROM anon, authenticated;
GRANT ALL ON public.pack_gifts TO service_role;

-- Ouverture d'un pack offert : le cadeau est marqué ouvert et le gain ajouté dans la même transaction, jamais deux fois.
CREATE OR REPLACE FUNCTION public.open_gift_pack(p_wallet text, p_gift uuid, p_pack text, p_rarity text, p_reward integer, p_roll integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_pack    text;
  v_balance numeric;
  v_lb      text;
BEGIN
  IF p_reward IS NULL OR p_reward < 0 THEN RETURN jsonb_build_object('error', 'invalid'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('omero_pack:' || lower(p_wallet)));
  UPDATE pack_gifts SET opened_at = now() WHERE id = p_gift AND same_wallet(wallet, p_wallet) AND pack = p_pack AND opened_at IS NULL RETURNING pack INTO v_pack;
  IF v_pack IS NULL THEN RETURN jsonb_build_object('error', 'gift_used'); END IF;
  IF p_reward > 0 THEN
    INSERT INTO octo_transactions (wallet_address, type, amount, label) VALUES (p_wallet, 'pack', p_reward, 'pack_win:' || v_pack || ':' || p_rarity);
    SELECT wallet_address INTO v_lb FROM leaderboard_octo WHERE same_wallet(wallet_address, p_wallet) ORDER BY total_octo DESC LIMIT 1;
    PERFORM add_leaderboard_octo(coalesce(v_lb, p_wallet), p_reward);
  END IF;
  -- free reste faux : ce cadeau ne prend pas la place du pack gratuit du jour
  INSERT INTO pack_openings (wallet, pack, cost, rarity, reward, roll, free) VALUES (p_wallet, v_pack, 0, p_rarity, p_reward, p_roll, false);
  SELECT coalesce(sum(amount), 0) INTO v_balance FROM octo_transactions WHERE same_wallet(wallet_address, p_wallet);
  RETURN jsonb_build_object('ok', true, 'balance', v_balance);
END $$;
REVOKE ALL ON FUNCTION public.open_gift_pack(text, uuid, text, text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_gift_pack(text, uuid, text, text, integer, integer) TO service_role;

-- Notification « un pack t'attend »
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('follow', 'mention', 'reply', 'like', 'repost', 'quote', 'reply_like', 'reply_reply', 'tip', 'chill',
                  'weekly_box', 'ambassador', 'price_alert', 'wallet_trade', 'rug_alert', 'referral_gain', 'referral_recap', 'app_review',
                  'nft', 'warren', 'security', 'payout', 'level_pack')) NOT VALID;

-- Donne les packs manquants jusqu'au niveau atteint. p_packs[1] est le tirage du niveau 0, et ainsi de suite.
CREATE OR REPLACE FUNCTION public.grant_level_packs(p_wallet text, p_packs text[])
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n int := 0;
BEGIN
  IF coalesce(p_wallet, '') = '' OR coalesce(array_length(p_packs, 1), 0) NOT BETWEEN 1 AND 16 THEN RETURN 0; END IF;
  FOR r IN INSERT INTO pack_gifts (wallet, level, pack) SELECT p_wallet, i - 1, p_packs[i] FROM generate_series(1, array_length(p_packs, 1)) i
           ON CONFLICT (wallet, level) DO NOTHING RETURNING level, pack LOOP
    INSERT INTO notifications (wallet, kind, actor, ref, data)
      VALUES (p_wallet, 'level_pack', 'omdotfun', 'level_pack:' || r.level, jsonb_build_object('level', r.level, 'pack', r.pack)) ON CONFLICT DO NOTHING;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.grant_level_packs(text, text[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_level_packs(text, text[]) TO service_role;
