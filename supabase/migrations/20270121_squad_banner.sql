-- Bannière d'une squad, choisie par son créateur (le logo existe déjà : logo_url)
ALTER TABLE public.squads ADD COLUMN IF NOT EXISTS banner_url text;
