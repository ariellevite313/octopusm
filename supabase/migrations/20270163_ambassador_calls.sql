-- Appels à candidatures ambassadeur lancés depuis l'admin : date d'ouverture et nombre total de places.
-- Peut être relancé sans effet.
-- À lancer avec : docker exec -i supabase-db psql -U supabase_admin -d postgres < supabase/migrations/20270163_ambassador_calls.sql
alter table public.ambassador_settings add column if not exists opens_at timestamptz;
alter table public.ambassador_settings add column if not exists max_places integer check (max_places is null or max_places between 1 and 500);
alter table public.ambassador_settings add column if not exists new_places integer check (new_places is null or new_places between 1 and 100);
-- Règle des 2 mois sans nouvelle personne : date de l'avertissement déjà envoyé
alter table public.ambassadors add column if not exists warned_at timestamptz;
-- Ambassadeur permanent : la règle des 2 mois ne s'applique pas à lui (l'admin peut toujours le retirer à la main)
alter table public.ambassadors add column if not exists permanent boolean not null default false;

-- Les 10 premiers ambassadeurs sont permanents. Ceux qui ne l'étaient pas encore sont ajoutés, et prévenus.
create temp table _amb (wallet text primary key);
insert into _amb (wallet) values
  ('GNWdzgK4Dx6hqViND8hSMbHmH2rpXL8faU82qgYqEhwD'),
  ('9yH4cipBpX5KfKPDksQRRAZraQ1EqennJWythddRDchd'),
  ('AY4RcTEXfYpmN7KmtSLjBEY9EpNW46PeuQs4F3rg6XAj'),
  ('B2nMKTCXSfw7RMKeoAJMabNSvMbXf21MYr4RteCZhKF'),
  ('41YV3RpAXCXDeRwHkdezMX7QvjtR8Gbfo4YJXjJhio3w'),
  ('CpRBk1rWwe53s9XMbNKZupKJs5pfcLYTj1grtiVsHW7o'),
  ('HveqiHZrtbYWoNfCinUgerCECWN1NsTLqfn6TBmLQANc'),
  ('Bks9KipXuraVXW36ERn6WqqJq9wyt5VxMSyzwkJgRFYK'),
  ('3dMsyPACJtwmxLbWussBx8KmTdPJzzJcqMb7zve36QRN'),
  ('9HcNq9g5PbWLsSZWvqFiYK6otFYoJBDWk5yhB9zmJspS');
insert into public.notifications (wallet, kind, actor)
  select w.wallet, 'ambassador', w.wallet from _amb w
  where not exists (select 1 from public.ambassadors a where a.wallet = w.wallet and a.active);
insert into public.ambassadors (wallet, active, permanent)
  select wallet, true, true from _amb
  on conflict (wallet) do update set active = true, permanent = true, warned_at = null;
drop table _amb;

-- Contrôle : doit afficher 10
select count(*) as ambassadeurs_permanents from public.ambassadors where active and permanent;
notify pgrst, 'reload schema';
