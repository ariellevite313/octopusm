-- Sécurité de la base (audit du 17/12/2026, couche base de données).
-- Idempotent : peut être relancé sans risque. Ne supprime aucune donnée.
-- Rappel : le site écrit uniquement côté serveur (clé service_role, qui ignore la RLS).
-- Chaque bloc est isolé : une erreur (droit manquant, table absente) est signalée par NOTICE et n'arrête pas le reste.

-- ═══════════════════════════════════════════════════════════════════════════════
-- 1. Écriture fermée aux rôles publics (réaffirmé, y compris pour PUBLIC et les tables créées depuis)
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'table write revoke skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'default table privileges (postgres) skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'default table privileges (supabase_admin) skipped: %', SQLERRM; END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 2. Fonctions : plus d'exécution par défaut pour PUBLIC
--    Le « REVOKE ... FROM PUBLIC » de 20270118 était fait avec IN SCHEMA, ce que Postgres ignore
--    (le droit EXECUTE de PUBLIC est un défaut global). Toute nouvelle fonction restait donc appelable
--    avec la clé anon. Ici le défaut global est retiré, puis toutes les fonctions SECURITY DEFINER
--    existantes sont refermées (sauf is_admin, lue par le site).
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC';
EXCEPTION WHEN others THEN RAISE NOTICE 'default function privileges (postgres) skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC';
EXCEPTION WHEN others THEN RAISE NOTICE 'default function privileges (supabase_admin) skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated';
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role';
EXCEPTION WHEN others THEN RAISE NOTICE 'default function privileges (public schema) skipped: %', SQLERRM; END $$;

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND p.prokind = 'f'
             AND p.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype)
             AND p.proname <> 'is_admin'
  LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    EXCEPTION WHEN others THEN RAISE NOTICE 'function % skipped: %', f, SQLERRM; END;
  END LOOP;
END $$;

-- Fonctions SECURITY DEFINER sans search_path figé : on le fige (évite le détournement par un objet homonyme)
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
             AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')
  LOOP
    BEGIN
      -- Même résolution qu'une requête PostgREST (public puis extensions), pg_temp en dernier
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, extensions, pg_temp', f);
    EXCEPTION WHEN others THEN RAISE NOTICE 'search_path % skipped: %', f, SQLERRM; END;
  END LOOP;
END $$;

-- Fonctions d'identité lues par les politiques RLS : elles restent appelables (lecture seule)
DO $$ BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'is_admin grant skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.same_wallet(text, text) TO anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'same_wallet grant skipped: %', SQLERRM; END $$;

-- get_wallet_address() : 20261105 la remplaçait dans un bloc qui pouvait échouer en silence (NOTICE),
-- laissant l'ancienne version qui lisait user_metadata (modifiable par l'utilisateur lui-même).
DO $$ BEGIN
  EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.get_wallet_address()
    RETURNS text LANGUAGE sql STABLE SET search_path = public AS
    $b$ SELECT (auth.jwt() -> 'app_metadata' ->> 'wallet_address') $b$
  $f$;
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_wallet_address() TO anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'get_wallet_address() not replaced (%): fix it by hand to read app_metadata.', SQLERRM; END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 3. Politiques d'écriture dormantes : supprimées (l'intrusion de décembre passait par une politique
--    d'écriture + un droit d'écriture). Une politique FOR ALL devient une politique de lecture équivalente.
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE p record; newname text; rl text;
BEGIN
  FOR p IN SELECT schemaname, tablename, policyname, cmd, roles, qual FROM pg_policies
           WHERE schemaname = 'public' AND cmd IN ('ALL', 'INSERT', 'UPDATE', 'DELETE')
             AND NOT (roles <@ ARRAY['service_role', 'drc20_indexer']::name[])
  LOOP
    BEGIN
      IF p.cmd = 'ALL' AND p.qual IS NOT NULL THEN
        newname := left(p.policyname, 55) || '_select';
        IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = p.schemaname AND tablename = p.tablename AND policyname = newname) THEN
          SELECT string_agg(CASE WHEN r::text = 'public' THEN 'public' ELSE quote_ident(r::text) END, ', ') INTO rl FROM unnest(p.roles) r;
          EXECUTE format('CREATE POLICY %I ON %I.%I FOR SELECT TO %s USING (%s)', newname, p.schemaname, p.tablename, rl, p.qual);
        END IF;
      END IF;
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
      RAISE NOTICE 'write policy dropped: %.% (%)', p.tablename, p.policyname, p.cmd;
    EXCEPTION WHEN others THEN RAISE NOTICE 'policy %.% skipped: %', p.tablename, p.policyname, SQLERRM; END;
  END LOOP;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 4. Tables sans RLS (créées hors migrations : wallets, payments, updown_bets, prediction_history,
--    referral_codes, referrals, admins…). Sans RLS, la clé anon lit TOUTES les lignes et Realtime
--    diffuse toutes les modifications.
--    - Tables privées : lecture limitée à ses propres lignes (+ admins). Le serveur (service_role) n'est pas concerné.
--    - admins : lecture fermée (liste des comptes à cibler).
--    - Autres : RLS activée avec une lecture publique identique à aujourd'hui (rien ne casse), signalée en NOTICE.
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  t record;
  own_col text;
  own_expr text;
  priv jsonb := jsonb_build_object(
    'payments',             'user_wallet',
    'prediction_history',   'wallet_address',
    'updown_bets',          'wallet_address',
    'user_task_completions','wallet_address',
    'referral_codes',       'wallet_address',
    'referrals',            'referrer_wallet');
  me text := '(SELECT auth.jwt() -> ''app_metadata'' ->> ''wallet_address'')';
BEGIN
  FOR t IN SELECT c.relname::text AS relname FROM pg_class c
           WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
      IF t.relname = 'admins' THEN
        -- Pas de REVOKE : la politique admin de token_launches lit cette table, elle renverrait une erreur au lieu de « faux »
        -- Chacun ne voit que sa propre ligne : la politique admin de token_launches continue de marcher, la liste ne fuit plus
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'admins' AND column_name = 'wallet_address')
           AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admins' AND policyname = 'admins_read_own') THEN
          EXECUTE format('CREATE POLICY admins_read_own ON public.admins FOR SELECT TO authenticated USING (public.same_wallet(wallet_address, %s))', me);
        END IF;
        RAISE NOTICE 'RLS enabled on admins (own row only)';
      ELSIF priv ? t.relname THEN
        own_col := priv ->> t.relname;
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t.relname AND column_name = own_col) THEN
          own_expr := format('public.same_wallet(%I, %s)', own_col, me);
          IF t.relname = 'referrals' AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'referrals' AND column_name = 'referred_wallet') THEN
            own_expr := own_expr || format(' OR public.same_wallet(referred_wallet, %s)', me);
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t.relname AND policyname = t.relname || '_read_own') THEN
            EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)', t.relname || '_read_own', t.relname, own_expr);
          END IF;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t.relname AND policyname = t.relname || '_read_admin') THEN
          EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_admin())', t.relname || '_read_admin', t.relname);
        END IF;
        RAISE NOTICE 'RLS enabled on % (own rows + admins)', t.relname;
      ELSE
        IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t.relname AND policyname = t.relname || '_public_read') THEN
          EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)', t.relname || '_public_read', t.relname);
        END IF;
        RAISE NOTICE 'RLS enabled on % with public read kept: review whether it holds private data', t.relname;
      END IF;
    EXCEPTION WHEN others THEN RAISE NOTICE 'RLS on % skipped: %', t.relname, SQLERRM; END;
  END LOOP;
END $$;

-- Lecture de ses propres lignes (les anciennes politiques lisaient un claim inexistant ou n'ont jamais été créées)
DO $$ BEGIN
  IF to_regclass('public.withdrawal_requests') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'withdrawal_requests' AND policyname = 'withdrawal_requests_read_own') THEN
    EXECUTE 'CREATE POLICY withdrawal_requests_read_own ON public.withdrawal_requests FOR SELECT TO authenticated
             USING (public.same_wallet(wallet_address, (SELECT auth.jwt() -> ''app_metadata'' ->> ''wallet_address'')))';
  END IF;
EXCEPTION WHEN others THEN RAISE NOTICE 'withdrawal_requests_read_own skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  IF to_regclass('public.octo_transactions') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'octo_transactions' AND policyname = 'octo_transactions_read_own') THEN
    EXECUTE 'CREATE POLICY octo_transactions_read_own ON public.octo_transactions FOR SELECT TO authenticated
             USING (public.same_wallet(wallet_address, (SELECT auth.jwt() -> ''app_metadata'' ->> ''wallet_address'')))';
  END IF;
EXCEPTION WHEN others THEN RAISE NOTICE 'octo_transactions_read_own skipped: %', SQLERRM; END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 5. Colonnes secrètes : jamais lisibles par anon/authenticated sur une table dont des lignes sont lisibles
--    (vanity_secret_key, dbc_config_secret, *_secret, private_key, password…).
--    Si un droit SELECT sur toute la table a été redonné, on repasse aux droits colonne par colonne.
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE t record; r text; cols text;
BEGIN
  FOR t IN SELECT DISTINCT c.table_name FROM information_schema.columns c
           JOIN pg_class k ON k.relname = c.table_name AND k.relnamespace = 'public'::regnamespace AND k.relkind IN ('r', 'p')
           WHERE c.table_schema = 'public'
             -- seulement les tables dont des lignes sont lisibles avec la clé publique
             AND (NOT k.relrowsecurity OR EXISTS (
                   SELECT 1 FROM pg_policies pp WHERE pp.schemaname = 'public' AND pp.tablename = c.table_name
                     AND pp.cmd IN ('SELECT', 'ALL') AND pp.roles && ARRAY['public', 'anon', 'authenticated']::name[]))
             AND (c.column_name ~*'(secret|private_key|privkey|password|passwd|mnemonic|seed_phrase|api_key|key_hash|token_hash|access_token|refresh_token)')
  LOOP
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      BEGIN
        IF has_table_privilege(r, format('public.%I', t.table_name), 'SELECT') THEN
          SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = t.table_name
            AND column_name !~* '(secret|private_key|privkey|password|passwd|mnemonic|seed_phrase|api_key|key_hash|token_hash|access_token|refresh_token)';
          EXECUTE format('REVOKE SELECT ON public.%I FROM %I', t.table_name, r);
          IF cols IS NOT NULL THEN
            EXECUTE format('GRANT SELECT (%s) ON public.%I TO %I', cols, t.table_name, r);
          END IF;
          RAISE NOTICE 'secret columns of % hidden from %', t.table_name, r;
        END IF;
      EXCEPTION WHEN others THEN RAISE NOTICE 'secret columns of % (%) skipped: %', t.table_name, r, SQLERRM; END;
    END LOOP;
  END LOOP;
END $$;
-- Les deux secrets connus de launchpad_tokens, explicitement (sans effet si déjà retirés)
DO $$ BEGIN
  EXECUTE 'REVOKE SELECT (vanity_secret_key, dbc_config_secret) ON public.launchpad_tokens FROM PUBLIC, anon, authenticated';
EXCEPTION WHEN others THEN RAISE NOTICE 'launchpad_tokens secret revoke skipped: %', SQLERRM; END $$;

-- Tables purement serveur contenant des secrets : aucun accès direct, même si la RLS était désactivée à la main
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['vanity_keypair_pool', 'agent_wallets', 'agent_wallet_actions', 'aido_links', 'user_2fa',
                           'oauth_clients', 'oauth_codes', 'oauth_tokens', 'partners', 'webhook_deliveries',
                           'wallet_auth_nonces', 'used_payments', 'used_signatures', 'security_events', 'admin_audit_log',
                           'wallet_ips', 'blocked_ips', 'trusted_ips', 'rate_limits', 'ai_mandates', 'x_links',
                           'dm_conversations', 'dm_messages', 'chats', 'chat_members', 'chat_messages', 'chat_reactions',
                           'notifications', 'post_bookmarks', 'tracked_wallets', 'terminal_alerts', 'om_limit_orders',
                           'agent_exit_rules', 'ambassador_applications', 'discover_listing_payments', 'nft_pending']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      BEGIN
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
      EXCEPTION WHEN others THEN RAISE NOTICE 'lock % skipped: %', t, SQLERRM; END;
    END IF;
  END LOOP;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 6. Realtime : les tables privées ne sont pas diffusées (le site n'y est pas abonné)
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables) THEN
    FOREACH t IN ARRAY ARRAY['dm_conversations', 'dm_messages', 'chats', 'chat_members', 'chat_messages', 'chat_reactions',
                             'notifications', 'launchpad_tokens', 'vanity_keypair_pool', 'agent_wallets', 'agent_wallet_actions',
                             'user_2fa', 'oauth_clients', 'oauth_codes', 'oauth_tokens', 'partners', 'wallet_auth_nonces',
                             'security_events', 'admin_audit_log', 'wallet_ips', 'x_links', 'payments', 'referral_codes',
                             'referrals', 'referral_commissions', 'wallets']
    LOOP
      IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
          RAISE NOTICE 'realtime: % removed', t;
        EXCEPTION WHEN others THEN RAISE NOTICE 'realtime % skipped: %', t, SQLERRM; END;
      END IF;
    END LOOP;
  ELSIF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND puballtables) THEN
    RAISE NOTICE 'supabase_realtime publishes ALL tables: RLS (section 4/5) is what protects private rows';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 7. Stockage : aucun envoi, remplacement, suppression ni listing de fichiers depuis le navigateur.
--    Tous les envois passent par le serveur (clé service_role, qui ignore ces règles).
--    Les fichiers des buckets publics restent servis par leur lien public (qui n'utilise pas ces règles).
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT tablename, policyname, cmd FROM pg_policies
           WHERE schemaname = 'storage' AND tablename = 'objects'
             AND NOT (roles <@ ARRAY['service_role']::name[])
             AND policyname <> 'market-images public read'
  LOOP
    BEGIN
      EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', p.policyname);
      RAISE NOTICE 'storage.objects policy dropped: % (%)', p.policyname, p.cmd;
    EXCEPTION WHEN others THEN RAISE NOTICE 'storage policy % skipped: %', p.policyname, SQLERRM; END;
  END LOOP;
  FOR p IN SELECT tablename, policyname, cmd FROM pg_policies
           WHERE schemaname = 'storage' AND tablename = 'buckets' AND cmd <> 'SELECT'
             AND NOT (roles <@ ARRAY['service_role']::name[])
  LOOP
    BEGIN
      EXECUTE format('DROP POLICY IF EXISTS %I ON storage.buckets', p.policyname);
      RAISE NOTICE 'storage.buckets policy dropped: % (%)', p.policyname, p.cmd;
    EXCEPTION WHEN others THEN RAISE NOTICE 'storage bucket policy % skipped: %', p.policyname, SQLERRM; END;
  END LOOP;
END $$;
DO $$ BEGIN
  EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY';
EXCEPTION WHEN others THEN RAISE NOTICE 'storage.objects RLS skipped: %', SQLERRM; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY';
EXCEPTION WHEN others THEN RAISE NOTICE 'storage.buckets RLS skipped: %', SQLERRM; END $$;
-- Avatars, bannières, photos de groupes et de squads : images uniquement (le serveur détecte déjà le vrai type)
DO $$ BEGIN
  UPDATE storage.buckets
     SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
   WHERE id = 'avatars' AND allowed_mime_types IS NULL;
EXCEPTION WHEN others THEN RAISE NOTICE 'avatars mime types skipped: %', SQLERRM; END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 8. Double versement : une seule commission de partage / partenaire par wallet, par pool et par jeton
--    (une résolution relancée ne peut plus recréditer un solde retirable).
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_commissions_pool_share
           ON public.referral_commissions (referrer_wallet, referred_wallet, (amount_clt > 0))
           WHERE referred_wallet LIKE ''share:%'' OR referred_wallet LIKE ''partner:%''';
EXCEPTION
  WHEN unique_violation THEN RAISE NOTICE 'uq_referral_commissions_pool_share not created: duplicate share/partner commissions already exist, review them then re-run.';
  WHEN others THEN RAISE NOTICE 'uq_referral_commissions_pool_share skipped: %', SQLERRM;
END $$;
