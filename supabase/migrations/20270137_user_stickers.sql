-- Stickers créés par les gens (image, texte ou courte vidéo), comme sur WhatsApp. Servis par /api/stickers/:id/img.
create table if not exists public.user_stickers (
  id uuid primary key default gen_random_uuid(),
  wallet text not null,
  path text not null,
  animated boolean not null default false,
  created_at timestamptz not null default now(),
  hidden boolean not null default false
);
create index if not exists user_stickers_wallet_idx on public.user_stickers (wallet, created_at desc) where not hidden;
alter table public.user_stickers enable row level security;

-- Stickers enregistrés depuis un message ou un post (les siens ou ceux des autres) : la rangée « Favoris »
create table if not exists public.sticker_saves (
  wallet text not null,
  url text not null,
  created_at timestamptz not null default now(),
  primary key (wallet, url)
);
alter table public.sticker_saves enable row level security;
