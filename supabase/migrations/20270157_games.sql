-- Page Gaming : les jeux se gèrent dans Admin > Games (ajouter, remplacer, cacher, annoncer « Soon »), sans redéployer.
-- plays = parties lancées depuis OM. Aucun wallet ni adresse IP gardé. Peut être relancé sans effet.
create table if not exists public.games (
  id          text primary key default gen_random_uuid()::text,
  name        text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 160),
  category    text not null default '' check (char_length(category) <= 30),
  image       text,
  url         text check (url is null or url ~ '^https://sefaco\.xyz(/|$)'),   -- sécurité : seulement les jeux de Sefaco
  place       text not null default 'main' check (place in ('top', 'main')),   -- grande image, liste
  status      text not null default 'live' check (status in ('live', 'soon', 'hidden')),
  pos         int  not null default 0,
  plays       bigint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.games enable row level security;
revoke all on public.games from anon, authenticated;
grant all on public.games to service_role;

create or replace function public.game_play(p_game text) returns void
language sql security definer set search_path = public as $$
  update public.games set plays = plays + 1 where id = p_game and status = 'live';
$$;
revoke all on function public.game_play(text) from public, anon, authenticated;
grant execute on function public.game_play(text) to service_role;

-- Jeux de départ, seulement si la table est vide : un jeu supprimé dans l'admin ne revient pas
insert into public.games (id, name, description, category, image, url, place, pos, created_at)
select v.id, v.name, v.description, v.category, v.image, v.url, v.place, v.pos, '2026-12-01'::timestamptz
from (values
  ('aura-city', 'Aura City',           '',                                                                '3D',        '/games/aura-city.webp',  'https://sefaco.xyz/3d',       'top',  0),
  ('adventure', 'Go on an adventure',  'Harvest, sort, protect the forest and make briquettes.',          'Adventure', '/games/adventure.webp',  'https://sefaco.xyz/aventure', 'main', 1),
  ('monsters',  'Fight the monsters',  'Fight and capture the waste monsters.',                           'Combat',    '/games/monsters.webp',   'https://sefaco.xyz/combat',   'main', 2),
  ('race',      'Car race',            'Beat 3 opponents over 5 stages.',                                 'Racing',    '/games/race.webp',       'https://sefaco.xyz/course',   'main', 3),
  ('sefaco-3d', 'Sefaco 3D',           'An open city, monsters, races and evenings with friends, in 3D.', '3D',        '/games/sefaco-3d.webp',  'https://sefaco.xyz/3d',       'main', 4)
) as v(id, name, description, category, image, url, place, pos)
where not exists (select 1 from public.games);
-- Avis des joueurs : un par jeu et par compte. Lecture et écriture par le serveur seulement.
create table if not exists public.game_reviews (
  id          uuid primary key default gen_random_uuid(),
  game        text not null references public.games (id) on delete cascade,
  wallet      text not null,
  rating      smallint not null check (rating between 1 and 5),
  body        text not null check (char_length(body) between 3 and 600),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (game, wallet)
);
create index if not exists idx_game_reviews_recent on public.game_reviews (updated_at desc) where not hidden;
create index if not exists idx_game_reviews_wallet on public.game_reviews (wallet);
alter table public.game_reviews enable row level security;
revoke all on public.game_reviews from anon, authenticated;
grant all on public.game_reviews to service_role;

create or replace function public.game_reviews_summary() returns table (total bigint, average numeric)
language sql stable security definer set search_path = public as $$
  select count(*), round(avg(rating), 1) from public.game_reviews where not hidden;
$$;
revoke all on function public.game_reviews_summary() from public, anon, authenticated;
grant execute on function public.game_reviews_summary() to service_role;
notify pgrst, 'reload schema';
