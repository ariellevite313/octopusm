-- Statuts (comme WhatsApp) : une photo ou un texte visible 24 h, avec la liste de qui l'a vu.
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  wallet text not null,
  kind text not null check (kind in ('image', 'text')),
  media_url text,
  body text not null default '' check (char_length(body) <= 300),
  bg text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  hidden boolean not null default false
);
create index if not exists statuses_active_idx on public.statuses (expires_at desc) where not hidden;
create index if not exists statuses_wallet_idx on public.statuses (wallet, created_at desc);

create table if not exists public.status_views (
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer text not null,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer)
);

alter table public.statuses enable row level security;
alter table public.status_views enable row level security;
