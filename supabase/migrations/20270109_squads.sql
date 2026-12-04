-- Squads du hackathon : chaque projet est une squad (l'équipe + ceux qui votent pour lui).
-- La squad affichée à côté du nom sur le profil (id du projet du hackathon).
alter table public.wallets add column if not exists profile_squad uuid;
