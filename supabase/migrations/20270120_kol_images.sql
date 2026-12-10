-- Photo de profil et compte X des KOLs (lus sur kolscan.io), pour les bulles du graphique et l'activité
ALTER TABLE public.kol_wallets ADD COLUMN IF NOT EXISTS image text;
ALTER TABLE public.kol_wallets ADD COLUMN IF NOT EXISTS twitter text;
