-- Sécurité : personne ne peut se donner le rôle admin (ni modifier la table wallets) depuis le navigateur.
-- Le site écrit dans wallets uniquement côté serveur (clé service) : on retire l'écriture aux rôles publics.
REVOKE INSERT, UPDATE, DELETE ON public.wallets FROM anon, authenticated;

-- Garde-fou en plus : le rôle ne change que par le serveur (service_role) ou en SQL direct par l'équipe
CREATE OR REPLACE FUNCTION public.wallets_protect_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE jwt_role text := coalesce(current_setting('request.jwt.claims', true)::json->>'role', '');
BEGIN
  IF jwt_role IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' AND coalesce(NEW.role, 'user') <> 'user' THEN
      RAISE EXCEPTION 'role is not editable';
    ELSIF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'role is not editable';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wallets_protect_role ON public.wallets;
CREATE TRIGGER trg_wallets_protect_role BEFORE INSERT OR UPDATE ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.wallets_protect_role();
