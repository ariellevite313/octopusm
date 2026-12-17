-- Audit sécurité authentification (17 décembre 2026).

-- 1. Coupure de toutes les sessions d'un compte (appelée par la fonction wallet-auth quand elle reprend
--    un compte qu'elle n'a pas lié elle-même). Service role uniquement.
CREATE OR REPLACE FUNCTION public.auth_revoke_user_sessions(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;
  DELETE FROM auth.refresh_tokens WHERE user_id = p_user::text;
  DELETE FROM auth.sessions WHERE user_id = p_user;
END $$;
REVOKE ALL ON FUNCTION public.auth_revoke_user_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_revoke_user_sessions(uuid) TO service_role;

-- 2. Journal de sécurité : jamais lisible ni modifiable avec la clé publique (RLS déjà active, sans politique)
DO $$ BEGIN
  EXECUTE 'REVOKE ALL ON public.security_events FROM anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'security_events skipped: %', SQLERRM; END $$;

-- 3. Journal des actions admin et nonces de connexion : idem
DO $$ BEGIN
  EXECUTE 'REVOKE ALL ON public.admin_audit_log FROM anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'admin_audit_log skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'REVOKE ALL ON public.wallet_auth_nonces FROM anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'wallet_auth_nonces skipped: %', SQLERRM; END $$;

-- 4. Secrets d'API et d'OAuth : uniquement côté serveur (service role)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['partners', 'oauth_clients', 'oauth_codes', 'oauth_tokens', 'user_2fa', 'x_links'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;
