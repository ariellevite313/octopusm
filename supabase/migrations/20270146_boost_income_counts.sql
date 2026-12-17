-- Les Omeros reçus quand quelqu'un paie un boost comptent dans le total (classement, niveaux, profil).
CREATE OR REPLACE FUNCTION public.trg_boost_income_leaderboard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lb text;
BEGIN
  SELECT wallet_address INTO v_lb FROM leaderboard_octo WHERE same_wallet(wallet_address, NEW.wallet_address) ORDER BY total_octo DESC LIMIT 1;
  PERFORM add_leaderboard_octo(coalesce(v_lb, NEW.wallet_address), NEW.amount);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.trg_boost_income_leaderboard() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS boost_income_leaderboard ON public.octo_transactions;
CREATE TRIGGER boost_income_leaderboard AFTER INSERT ON public.octo_transactions
  FOR EACH ROW WHEN (NEW.type = 'boost' AND NEW.amount > 0)
  EXECUTE FUNCTION public.trg_boost_income_leaderboard();

-- Rattrapage des paiements de boost déjà reçus, une seule fois
CREATE TABLE IF NOT EXISTS public.schema_marks (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.schema_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schema_marks FROM anon, authenticated;
DO $$
DECLARE r record; v_lb text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.schema_marks WHERE name = 'boost_income_backfill') THEN RETURN; END IF;
  FOR r IN SELECT wallet_address AS wallet, sum(amount) AS total FROM public.octo_transactions WHERE type = 'boost' AND amount > 0 GROUP BY wallet_address LOOP
    SELECT wallet_address INTO v_lb FROM public.leaderboard_octo WHERE same_wallet(wallet_address, r.wallet) ORDER BY total_octo DESC LIMIT 1;
    PERFORM public.add_leaderboard_octo(coalesce(v_lb, r.wallet), r.total);
  END LOOP;
  INSERT INTO public.schema_marks (name) VALUES ('boost_income_backfill');
END $$;
