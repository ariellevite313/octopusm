-- Codes de liaison OM <-> Aido : 10 minutes, un seul usage, créés depuis la session OM et confirmés dans Aido par signature.
-- À lancer avec : docker exec -i supabase-db psql -U supabase_admin -d postgres < supabase/migrations/20270161_aido_link_codes.sql
create table if not exists public.aido_link_codes (
  code        text primary key,
  wallet      text not null,                       -- compte OM qui demande la liaison
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index if not exists aido_link_codes_wallet on public.aido_link_codes (wallet);
-- Lecture et écriture par le serveur seulement
alter table public.aido_link_codes enable row level security;
revoke all on public.aido_link_codes from anon, authenticated;
grant all on public.aido_link_codes to service_role;
notify pgrst, 'reload schema';
