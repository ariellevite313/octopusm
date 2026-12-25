-- Niveaux de gains : 16 niveaux selon ce que la personne a gagné sur OM, avec une prime par niveau.
-- Peut être relancé sans effet.

-- 1. Frais créateur réclamés : montant relu sur la blockchain (le montant envoyé par le navigateur ne compte jamais ici)
alter table public.creator_fee_claims add column if not exists verified_usd numeric;
alter table public.creator_fee_claims add column if not exists verified_at timestamptz;
alter table public.creator_fee_claims add column if not exists verify_note text;
alter table public.creator_fee_claims add column if not exists tx_at timestamptz;

-- 2. Date de lancement : les gains d'avant donnent le niveau, seuls les niveaux atteints après donnent une prime
create table if not exists public.level_config (
  id          int primary key default 1 check (id = 1),
  launched_at timestamptz not null default now()
);
insert into public.level_config (id) values (1) on conflict (id) do nothing;

-- 3. Demandes de prime. review : accord de l'admin d'abord ; ready : à payer ; paid ; rejected
create table if not exists public.level_claims (
  id          uuid primary key default gen_random_uuid(),
  wallet      text not null,
  levels      int[] not null,
  amount_usd  numeric not null check (amount_usd >= 0),
  has_gift    boolean not null default false,   -- appartement : réglé avec l'admin
  coin        text not null check (coin in ('usdc', 'usdt')),
  status      text not null check (status in ('review', 'ready', 'paid', 'rejected')),
  earned_usd  numeric not null,
  paid_tx     text,
  reason      text,
  reviewed_by text,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  paid_at     timestamptz
);
create unique index if not exists uq_level_claims_open on public.level_claims (wallet) where status in ('review', 'ready');
create index if not exists idx_level_claims_status on public.level_claims (status, created_at);

-- Chaque niveau ne se demande qu'une fois par compte
create table if not exists public.level_rewards (
  wallet     text not null,
  level      int  not null check (level between 0 and 15),
  claim_id   uuid not null references public.level_claims (id) on delete cascade,
  amount_usd numeric not null,
  created_at timestamptz not null default now(),
  primary key (wallet, level)
);

-- Dernier niveau calculé : part de parrainage, badge et suivi dans l'admin
create table if not exists public.level_cache (
  wallet     text primary key,
  level      int not null,
  base       int not null default -1,           -- niveau au lancement : pas de prime jusque-là
  earned_usd numeric not null,
  tokens_usd numeric not null default 0,
  markets_usd numeric not null default 0,
  referral_usd numeric not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.level_config  enable row level security;
alter table public.level_claims  enable row level security;
alter table public.level_rewards enable row level security;
alter table public.level_cache   enable row level security;
revoke all on public.level_config, public.level_claims, public.level_rewards, public.level_cache from anon, authenticated;
grant all on public.level_config, public.level_claims, public.level_rewards, public.level_cache to service_role;

-- 4. Demande de prime, en une fois : les montants et les seuils sont ici, pas dans la requête.
create or replace function public.claim_level_rewards(p_wallet text, p_earned numeric, p_base int, p_coin text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  mins    constant numeric[] := array[20,150,350,2500,5000,14000,34000,58000,98000,185000,340000,675000,1400000,4200000,11200000,53200000];
  rewards constant numeric[] := array[1,5,10,100,115,439,1000,1199,1999,4349,7699,16700,35000,137550,350000,0];
  todo int[]; total numeric; gift boolean; cid uuid; past numeric;
begin
  if p_wallet is null or p_wallet = '' or p_earned is null or p_base is null or p_coin not in ('usdc', 'usdt') then return null; end if;
  -- Un seul passage à la fois par compte
  perform pg_advisory_xact_lock(hashtextextended('level:' || p_wallet, 0));
  if exists (select 1 from level_claims where wallet = p_wallet and status in ('review', 'ready')) then return null; end if;
  select array_agg(i - 1 order by i), coalesce(sum(rewards[i]), 0), coalesce(bool_or(i = 16), false)
    into todo, total, gift
    from generate_series(1, 16) i
   where p_earned >= mins[i] and i - 1 > p_base
     and not exists (select 1 from level_rewards r where r.wallet = p_wallet and r.level = i - 1);
  if todo is null then return null; end if;
  -- Payé à partir de 10 $ : les petites primes s'additionnent jusque-là
  if total < 10 and not gift then return null; end if;
  -- Garde-fou : toutes les primes du compte réunies ne dépassent jamais 5 % de ses gains
  select coalesce(sum(amount_usd), 0) into past from level_rewards where wallet = p_wallet;
  if past + total > p_earned * 0.05 then return null; end if;
  insert into level_claims (wallet, levels, amount_usd, has_gift, coin, status, earned_usd)
  values (p_wallet, todo, total, gift, p_coin, case when total >= 1000 or gift then 'review' else 'ready' end, p_earned)
  returning id into cid;
  insert into level_rewards (wallet, level, claim_id, amount_usd)
  select p_wallet, l, cid, rewards[l + 1] from unnest(todo) l;
  return cid;
end $$;
revoke all on function public.claim_level_rewards(text, numeric, int, text) from public, anon, authenticated;
grant execute on function public.claim_level_rewards(text, numeric, int, text) to service_role;
