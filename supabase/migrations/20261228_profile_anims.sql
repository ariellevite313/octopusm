-- Animations d'avatar débloquées avec le solde Omero, et couronne royale (1 milliard d'Omero).
-- Idempotent, ajoute seulement deux colonnes.
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS profile_anim  text;
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS profile_crown boolean NOT NULL DEFAULT false;
