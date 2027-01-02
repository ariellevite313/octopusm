-- Gaming : les jeux publiés par Sefaco (https://sefaco.xyz/jeux.json) arrivent tout seuls sur OM.
-- source = 'sefaco' : géré par la liste de Sefaco ; 'admin' : choisi dans Admin > Games, jamais écrasé. Peut être relancé sans effet.
-- À lancer avec : docker exec -i supabase-db psql -U supabase_admin -d postgres < supabase/migrations/20270165_games_sync.sql
alter table public.games add column if not exists source text not null default 'admin' check (source in ('admin', 'sefaco'));
notify pgrst, 'reload schema';
