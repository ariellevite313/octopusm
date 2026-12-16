-- Signets : chacun enregistre des posts pour les relire plus tard (privé, comme sur X)
create table if not exists public.post_bookmarks (
  wallet     text not null,
  post_id    uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (wallet, post_id)
);
create index if not exists post_bookmarks_wallet_idx on public.post_bookmarks (wallet, created_at desc);
alter table public.post_bookmarks enable row level security;
revoke all on public.post_bookmarks from anon, authenticated;
