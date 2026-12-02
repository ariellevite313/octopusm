-- Compte GitHub affiché sur le profil (nom d'utilisateur GitHub). Idempotent.
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS github_handle text;
