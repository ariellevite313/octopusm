-- Appels à candidatures ambassadeur lancés depuis l'admin : date d'ouverture et nombre total de places.
-- Peut être relancé sans effet.
-- À lancer avec : docker exec -i supabase-db psql -U supabase_admin -d postgres < supabase/migrations/20270163_ambassador_calls.sql
alter table public.ambassador_settings add column if not exists opens_at timestamptz;
alter table public.ambassador_settings add column if not exists max_places integer check (max_places is null or max_places between 1 and 500);
alter table public.ambassador_settings add column if not exists new_places integer check (new_places is null or new_places between 1 and 100);
-- Règle des 2 mois sans nouvelle personne : date de l'avertissement déjà envoyé
alter table public.ambassadors add column if not exists warned_at timestamptz;
notify pgrst, 'reload schema';
