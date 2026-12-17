-- La certification (puce de niveau) reste visible même si on dépense des Omeros :
-- on garde le plus haut total atteint (peak_octo). Le solde et le classement, eux, baissent quand on dépense.
ALTER TABLE public.leaderboard_octo ADD COLUMN IF NOT EXISTS peak_octo numeric NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.trg_octo_peak() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.peak_octo := GREATEST(coalesce(NEW.peak_octo, 0), coalesce(NEW.total_octo, 0), CASE WHEN TG_OP = 'UPDATE' THEN coalesce(OLD.peak_octo, 0) ELSE 0 END);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS octo_peak ON public.leaderboard_octo;
CREATE TRIGGER octo_peak BEFORE INSERT OR UPDATE ON public.leaderboard_octo FOR EACH ROW EXECUTE FUNCTION public.trg_octo_peak();

-- Rattrapage : total actuel ou total gagné dans l'historique, le plus haut des deux
UPDATE public.leaderboard_octo l SET peak_octo = GREATEST(l.peak_octo, l.total_octo, coalesce((
  SELECT sum(t.amount) FROM public.octo_transactions t WHERE t.amount > 0 AND lower(t.wallet_address) = lower(l.wallet_address)), 0));
