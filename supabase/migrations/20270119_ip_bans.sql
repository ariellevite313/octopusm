-- Bannissement en chaîne : un compte banni bloque ses adresses IP, et les comptes vus sur ces IP sont bannis aussi.

-- IP vues à chaque connexion d'un wallet
CREATE TABLE IF NOT EXISTS public.wallet_ips (
  wallet     text NOT NULL,
  ip         text NOT NULL,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now(),
  hits       int NOT NULL DEFAULT 1,
  PRIMARY KEY (wallet, ip)
);
CREATE INDEX IF NOT EXISTS wallet_ips_ip_idx ON public.wallet_ips (ip);
ALTER TABLE public.wallet_ips ENABLE ROW LEVEL SECURITY;

-- IP bloquées : plus de connexion ni d'action depuis elles
CREATE TABLE IF NOT EXISTS public.blocked_ips (
  ip         text PRIMARY KEY,
  reason     text,
  source     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.blocked_ips ENABLE ROW LEVEL SECURITY;

-- IP jamais bloquées (la tienne, celles de l'équipe)
CREATE TABLE IF NOT EXISTS public.trusted_ips (
  ip   text PRIMARY KEY,
  note text
);
ALTER TABLE public.trusted_ips ENABLE ROW LEVEL SECURITY;
INSERT INTO public.trusted_ips (ip, note) VALUES ('197.234.219.234', 'owner') ON CONFLICT DO NOTHING;

-- Enregistre l'IP d'une connexion
CREATE OR REPLACE FUNCTION public.note_wallet_ip(p_wallet text, p_ip text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO wallet_ips (wallet, ip) VALUES (p_wallet, p_ip)
  ON CONFLICT (wallet, ip) DO UPDATE SET last_seen = now(), hits = wallet_ips.hits + 1;
$$;

-- Bannit un wallet, bloque ses IP (sauf IP de confiance) et bannit les autres comptes vus sur ces IP (jamais un admin).
-- Renvoie le nombre de comptes bannis et d'IP bloquées.
CREATE OR REPLACE FUNCTION public.ban_wallet_cascade(p_wallet text, p_reason text, p_by text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text := CASE WHEN p_wallet LIKE '0x%' THEN lower(p_wallet) ELSE p_wallet END;
  n_ips int; n_wallets int;
BEGIN
  INSERT INTO banned_wallets (wallet, reason, banned_by) VALUES (k, p_reason, p_by) ON CONFLICT (wallet) DO NOTHING;

  INSERT INTO blocked_ips (ip, reason, source)
    SELECT DISTINCT wi.ip, 'IP of banned wallet ' || k, p_by FROM wallet_ips wi
    WHERE (CASE WHEN wi.wallet LIKE '0x%' THEN lower(wi.wallet) ELSE wi.wallet END) = k
      AND wi.ip NOT IN (SELECT ip FROM trusted_ips)
    ON CONFLICT (ip) DO NOTHING;
  GET DIAGNOSTICS n_ips = ROW_COUNT;

  INSERT INTO banned_wallets (wallet, reason, banned_by)
    SELECT DISTINCT CASE WHEN wi.wallet LIKE '0x%' THEN lower(wi.wallet) ELSE wi.wallet END,
           'Same IP as banned wallet ' || k, p_by
    FROM wallet_ips wi
    WHERE wi.ip IN (SELECT ip FROM wallet_ips w2
                    WHERE (CASE WHEN w2.wallet LIKE '0x%' THEN lower(w2.wallet) ELSE w2.wallet END) = k)
      AND wi.ip NOT IN (SELECT ip FROM trusted_ips)
      AND NOT EXISTS (SELECT 1 FROM wallets a WHERE a.address = wi.wallet AND a.role = 'admin')
    ON CONFLICT (wallet) DO NOTHING;
  GET DIAGNOSTICS n_wallets = ROW_COUNT;

  INSERT INTO security_events (kind, wallet, detail) VALUES ('cascade_ban', k, format('%s IP blocked, %s linked accounts banned', n_ips, n_wallets));
  RETURN jsonb_build_object('ips', n_ips, 'linked', n_wallets);
END $$;

REVOKE ALL ON FUNCTION public.note_wallet_ip(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ban_wallet_cascade(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.note_wallet_ip(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ban_wallet_cascade(text, text, text) TO service_role;

-- Attaque de décembre : IP déjà connues dans le journal admin (sauf IP de confiance)
INSERT INTO public.blocked_ips (ip, reason, source)
  SELECT DISTINCT regexp_replace(l.ip, '^::ffff:', ''), 'Intrusion 2026-12 (admin log)', 'system'
  FROM public.admin_audit_log l
  JOIN auth.users u ON u.id = l.admin_id
  WHERE l.ip IS NOT NULL AND l.ip <> ''
    AND regexp_replace(l.ip, '^::ffff:', '') NOT IN (SELECT ip FROM public.trusted_ips)
    AND CASE WHEN u.raw_app_meta_data->>'wallet_address' LIKE '0x%' THEN lower(u.raw_app_meta_data->>'wallet_address') ELSE u.raw_app_meta_data->>'wallet_address' END
        IN (SELECT wallet FROM public.banned_wallets)
  ON CONFLICT (ip) DO NOTHING;
INSERT INTO public.blocked_ips (ip, reason, source) VALUES ('43.224.224.162', 'Intrusion 2026-12', 'system') ON CONFLICT DO NOTHING;
SELECT ip, reason FROM public.blocked_ips ORDER BY created_at;
