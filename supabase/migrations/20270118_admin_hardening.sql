-- Durcissement de l'administration (diagnostic du 10 décembre 2026).

-- 1. is_admin() : un compte banni n'est jamais admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_wallet TEXT;
BEGIN
  v_wallet := (auth.jwt() -> 'app_metadata' ->> 'wallet_address');
  IF v_wallet IS NULL THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.banned_wallets b
             WHERE b.wallet = CASE WHEN v_wallet LIKE '0x%' THEN lower(v_wallet) ELSE v_wallet END) THEN
    RETURN false;
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.wallets WHERE address = v_wallet AND role = 'admin');
END $$;

-- 2. Fonctions : plus d'exécution par le navigateur par défaut (sauf les fonctions d'identité en lecture)
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated';
EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated';
EXCEPTION WHEN others THEN NULL; END $$;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND p.prokind = 'f'
             AND p.prorettype <> 'trigger'::regtype
             AND p.proname NOT IN ('is_admin', 'get_wallet_address', 'same_wallet')
  LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    EXCEPTION WHEN others THEN RAISE NOTICE 'skipped %: %', f, SQLERRM; END;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

-- 3. Vue qui contournait la sécurité ligne par ligne : toutes les prédictions de tout le monde lisibles
DO $$ BEGIN
  EXECUTE 'ALTER VIEW public.prediction_history_with_status SET (security_invoker = on)';
  EXECUTE 'REVOKE ALL ON public.prediction_history_with_status FROM anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'view skipped: %', SQLERRM; END $$;
