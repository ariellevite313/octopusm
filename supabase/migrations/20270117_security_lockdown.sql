-- Intrusion du 7 au 9 décembre 2026 : des comptes se sont donné le rôle admin (table wallets modifiable depuis le navigateur).
-- 1. Plus aucune écriture directe dans la base depuis le navigateur (le site écrit uniquement côté serveur, clé service).
-- 2. Comptes de l'attaquant bannis à vie, leurs traces supprimées.
-- 3. Alertes de sécurité pour les admins.

-- ── 1. Écriture fermée aux rôles publics, sur toutes les tables (et les futures) ──
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLES FROM anon, authenticated';
EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLES FROM anon, authenticated';
EXCEPTION WHEN others THEN NULL; END $$;
-- Règles devenues inutiles et dangereuses
DROP POLICY IF EXISTS wallets_update_own ON public.wallets;
DROP POLICY IF EXISTS mutuel_bets_insert_authed ON public.mutuel_bets;
DROP POLICY IF EXISTS updown_bets_insert ON public.updown_bets;
DROP POLICY IF EXISTS payments_insert_own ON public.payments;
DROP POLICY IF EXISTS mutuel_markets_insert_authed ON public.mutuel_markets;
DROP POLICY IF EXISTS tool_comments_insert ON public.tool_comments;
DROP POLICY IF EXISTS tool_ratings_insert ON public.tool_ratings;
DROP POLICY IF EXISTS tool_reactions_insert ON public.tool_reactions;

-- ── 2. Comptes de l'attaquant ──
CREATE TEMP TABLE intruders (wallet text PRIMARY KEY);
INSERT INTO intruders (wallet) VALUES
  ('0x006f1ee423a84a4adc2dedc9d8204565534036b8'),
  ('0x024c5e24eea0e7a3f54f035cc46770d6262176b9'),
  ('0x074b86c60758c81ddd7e939438a0edf8b6e0cbe1'),
  ('0x0d15218ff2c41549020229926988c3284c516e35'),
  ('0x13a5fe26f7af605c79b8a7a7125dcb054751e7ed'),
  ('0x14031141314d97bd7f23129b54a9345ad9afbeee'),
  ('0x184676632b4a02fcec056b95010270964e461d67'),
  ('0x18c75dcbe1d99998c35afacbbd68ac56c61a6fdf'),
  ('0x19f16b5e8d827c481fae6fc705107be64bee7f02'),
  ('0x1af7541dca1c747897d28acdc1600abbe1ef62b2'),
  ('0x206bdba2cc8005c2545f1756b55d4115eee7800c'),
  ('0x25b2d60c8c7fa98419f1a202c3919f1dd611bb3e'),
  ('0x2aeb52f5528b52c689325602fce9a96213baa3c0'),
  ('0x2fffdc2faac0d110c78e95de37b396ccd0739d99'),
  ('0x36e149e57eeeeaf09b2d8f902efcf46ba4481959'),
  ('0x3a4533a7287696235b0600bf49cc5bddf2a77964'),
  ('0x3ef15c24e5f636e491437fddf19bdf8f72ee61ee'),
  ('0x4038ad5fe0c7d544fd6477f7c734e21e3537f3b3'),
  ('0x4960332c36def361343d918d880fe275782c8675'),
  ('0x4deae7abcd4e5c1236449df987380d52cb766a6a'),
  ('0x5528aea436bdab5b9dc744797f706df763a893c4'),
  ('0x5da93f7881afab3f16f87b16e3fda7857dce0f64'),
  ('0x5e8a9183f2896995828426939f24e7f86fc57dc2'),
  ('0x5f10fe8db5302298d2e2cb45b816975abf2d967c'),
  ('0x605587739f3a806a366856bf172f6d418e2821fc'),
  ('0x62ff2fa6fe8059a84e99644a69e29420f511952d'),
  ('0x65fc8268df8f70c4250fa34663e82f0cdeedcb1b'),
  ('0x6cfef1ec9acaa92b3b04704f5e8007fadedd83f2'),
  ('0x6e4fbb4e333ac6d99ac7989f485d8bee063fc843'),
  ('0x6e8a2d38f95281855532ee974e3832b3be98da30'),
  ('0x7a9e68d1c936cec7fa1ccd59df43efbe85794597'),
  ('0x8c29dcf583702977ad7a4d30edce8aaf0de415f0'),
  ('0x8fac96de93dfe48fa01f93a470afbac64f8c3f04'),
  ('0x913e27a662f62018456b8fd778e89cecf95a494e'),
  ('0x996843e24697f4ada2d839929c74619456d451df'),
  ('0x9bd399e1407865961bab899fe2ec5d7af609228f'),
  ('0xb46263dfce9d74d60a02d713e64dfaf97d492725'),
  ('0xb9a5b44797536622d44aefddecbb64f4d1c7b6c7'),
  ('0xbd74c9e9de3501f2719262bcc3d3ce27af0d7956'),
  ('0xbec207faedf14e4dc390ce9833cce54b67c690bb'),
  ('0xc08701dec0ccc9a1e41ca63521c91ab878858035'),
  ('0xc9d322a611d473ad94a47d598861be644686c720'),
  ('0xd4cc9c3ceabd755b590bd02ee9925594e71ac690'),
  ('0xdb1f3ecd2ba9141f12a74b124ef1ff2a39806ae2'),
  ('0xe0bfdd810a6944508e18d0eecc0ea2a3a000f708'),
  ('0xe37128620f3d29e95a13b652ca0b2f7bbc844dff'),
  ('0xe7586a23e4ffed304b8ef562d5f99c48db302dde'),
  ('0xf5995633f0615a5fcb5ef8dc6c876007e8cdc634'),
  ('32DCTMy3hJHJLQtWzagzTfxWMEQEWftcBQcgSEKmkRm4'),
  ('3QaPd1kdWN6amtH7UuamnByVXApSWw9Vsh3qh2XUB4DS'),
  ('5awcSZ16CyGTdiTTwUT4tHGpappCafWzNHjWGswKMpsf'),
  ('7YcM24ccGmfHuV8gXPsqxhaL9c2dsfUG7M5SDbeWWNNx'),
  ('8gXsg3EmYothJeYMkJPYuGRPW2GPcSgTWRfQpPwVSJJB'),
  ('9NJodYVjdwoue6eKJwkLKKXrMJXnGGGRcF1s4pnEqRot'),
  ('9jfhXyehfwq6zWWzkr3nFCf53wCPW4XAM1tbdCQ9wHwR'),
  ('Bk3GfhgXqZYh8cSTmr9ShTHdVy9K1Et9U58DW7sHHwtV'),
  ('BotS3djzYucmkvWCTrRG3UZXTbz6JiQJDHvo2mX93S35'),
  ('CLMEmYkhmtKzySEPRKvj39bANd8UXVkteosQyBgScKEt'),
  ('Ev34HHe7vqDTiDV8r9hjNZuKg7Ed2dbNX8cDz8GYLNfc'),
  ('eSoBaahLAkps8xiKB17hP95Qb74RhhLNHMtosA1tFQc');
-- Adresse comparée sans majuscules pour l'EVM
CREATE OR REPLACE FUNCTION pg_temp.k(a text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN a LIKE '0x%' THEN lower(a) ELSE a END $$;

INSERT INTO public.banned_wallets (wallet, reason, banned_by)
  SELECT wallet, 'Security breach 2026-12 (self-granted admin)', 'system' FROM intruders
  ON CONFLICT (wallet) DO NOTHING;
UPDATE public.wallets SET role = 'user' WHERE pg_temp.k(address) IN (SELECT wallet FROM intruders);

-- Leurs traces : chaque suppression est isolée (une table absente n'arrête pas le reste)
DO $$
DECLARE q text;
BEGIN
  FOREACH q IN ARRAY ARRAY[
    'UPDATE public.wallets SET status = ''banned'' WHERE pg_temp.k(address) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.discover_apps WHERE pg_temp.k(owner) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.posts WHERE pg_temp.k(author) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.post_likes WHERE pg_temp.k(wallet) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.follows WHERE pg_temp.k(follower) IN (SELECT wallet FROM intruders) OR pg_temp.k(following) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.notifications WHERE pg_temp.k(actor) IN (SELECT wallet FROM intruders) OR pg_temp.k(wallet) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.discover_reviews WHERE pg_temp.k(wallet) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.market_comments WHERE pg_temp.k(wallet_address) IN (SELECT wallet FROM intruders)',
    'DELETE FROM public.community_members WHERE pg_temp.k(wallet) IN (SELECT wallet FROM intruders)',
    'UPDATE public.launchpad_tokens SET status = ''hidden'' WHERE pg_temp.k(creator_wallet) IN (SELECT wallet FROM intruders)',
    -- Marchés créés par l'attaquant : le journal admin ne montre que ses créations entre 18:14:30 et 18:24 (UTC)
    'DELETE FROM public.prediction_markets WHERE created_at >= ''2026-12-08 18:14:30+00'' AND created_at < ''2026-12-08 18:24:00+00''',
    'DELETE FROM public.referral_codes WHERE pg_temp.k(wallet_address) IN (SELECT wallet FROM intruders)'
  ] LOOP
    BEGIN EXECUTE q; EXCEPTION WHEN others THEN RAISE NOTICE 'skipped: % (%)', left(q, 70), SQLERRM; END;
  END LOOP;
END $$;

-- ── 3. Alertes de sécurité ──
CREATE TABLE IF NOT EXISTS public.security_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL,
  wallet     text,
  detail     text,
  ip         text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS security_events_created_idx ON public.security_events (created_at DESC);

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('follow', 'mention', 'reply', 'like', 'repost', 'quote', 'reply_like', 'reply_reply', 'tip', 'chill',
                  'weekly_box', 'ambassador', 'price_alert', 'wallet_trade', 'rug_alert', 'referral_gain', 'referral_recap', 'app_review',
                  'nft', 'warren', 'security')) NOT VALID;

-- Un compte devient admin (quelle que soit la manière) : alerte à tous les admins
CREATE OR REPLACE FUNCTION public.wallets_admin_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role = 'admin' AND (TG_OP = 'INSERT' OR OLD.role IS DISTINCT FROM 'admin') THEN
    INSERT INTO security_events (kind, wallet, detail) VALUES ('admin_granted', NEW.address, 'role set to admin');
    INSERT INTO notifications (wallet, kind, actor, ref, data)
      SELECT w.address, 'security', NEW.address, 'admin_granted:' || NEW.address, jsonb_build_object('event', 'admin_granted', 'label', NEW.address)
      FROM wallets w WHERE w.role = 'admin' AND w.address <> NEW.address
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wallets_admin_alert ON public.wallets;
CREATE TRIGGER trg_wallets_admin_alert AFTER INSERT OR UPDATE OF role ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.wallets_admin_alert();
