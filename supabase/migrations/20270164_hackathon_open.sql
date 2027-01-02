-- Hackathon ouvert sans date de fin ni limite de projets. Chaque projet diplômé et sain reçoit la moitié des frais que son token a rapportés à OM.
-- Peut être relancé sans effet.
-- À lancer avec : docker exec -i supabase-db psql -U supabase_admin -d postgres < supabase/migrations/20270164_hackathon_open.sql
drop trigger if exists hackathon_cap_trg on public.hackathon_projects;
drop function if exists public.hackathon_cap();

-- Une seule récompense par projet, fixée le jour où il est diplômé et sain. Lue et écrite seulement par le serveur.
create table if not exists public.hackathon_rewards (
  project_id  uuid primary key references public.hackathon_projects (id) on delete cascade,
  amount_usd  numeric     not null check (amount_usd > 0),
  volume_usd  numeric     not null,
  team_wallet text        not null,
  team_usd    numeric     not null,
  voters      jsonb       not null default '{}'::jsonb,   -- { wallet: montant en dollars }
  earned_at   timestamptz not null default now(),
  paid_at     timestamptz,
  paid_note   text
);
alter table public.hackathon_rewards enable row level security;
revoke all on public.hackathon_rewards from anon, authenticated;
grant all on public.hackathon_rewards to service_role;

-- Annonces de l'ancien calendrier (jours restants, fin au 26 janvier, 100 000 USDC) : elles ne sont plus vraies.
delete from public.announcements where series = 'hackathon-daily';
delete from public.announcements where series = 'hackathon-milestone' and template in ('announce', 'week_left', 'last_day', 'ended', 'paid', 'tier');
