-- Offres (max supply) de 500 000 à 1 milliard au lancement d'un token (avant : 10 millions au minimum).
-- À lancer avec : docker exec -i supabase-db psql -U supabase_admin -d postgres < supabase/migrations/20270160_token_supply.sql
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.launchpad_tokens'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%supply%' loop
    execute format('alter table public.launchpad_tokens drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.launchpad_tokens add constraint launchpad_tokens_supply_check check (supply between 500000 and 1000000000);
