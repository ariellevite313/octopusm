-- Page Gaming : les jeux se gèrent dans Admin > Games (ajouter, remplacer, cacher, annoncer « Soon »), sans redéployer.
-- plays = parties lancées depuis OM. Aucun wallet ni adresse IP gardé. Peut être relancé sans effet.
create table if not exists public.games (
  id          text primary key default gen_random_uuid()::text,
  name        text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 160),
  category    text not null default '' check (char_length(category) <= 30),
  image       text,
  url         text,
  place       text not null default 'main' check (place in ('top', 'main', 'side')),   -- grande image, liste, colonne « Game modes »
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
  ('sefaco-3d', 'Sefaco 3D',           'An open city, monsters, races and evenings with friends, in 3D.', '3D',        '/games/sefaco-3d.webp',  'https://sefaco.xyz/3d',       'main', 4),
  ('3d-city',   'Open city',           'Cars and places to visit',      '3D', '/games/3d/city.webp',   'https://sefaco.xyz/3d', 'side', 1),
  ('3d-adv',    'Sefaco Village',      'Adventure, villagers, houses',  '3D', '/games/3d/adv.webp',    'https://sefaco.xyz/3d', 'side', 2),
  ('3d-mon',    'Monster hunt',        '10 levels, giants, combos',     '3D', '/games/3d/mon.webp',    'https://sefaco.xyz/3d', 'side', 3),
  ('3d-race',   'Nitro race',          'Highway, tunnel, aqueduct',     '3D', '/games/3d/race.webp',   'https://sefaco.xyz/3d', 'side', 4),
  ('3d-kj',     'The Prowler',         'Giant monster, flying, police', '3D', '/games/3d/kj.webp',     'https://sefaco.xyz/3d', 'side', 5),
  ('3d-hant',   'Haunted house',       'Candles, creatures, chills',    '3D', '/games/3d/hant.webp',   'https://sefaco.xyz/3d', 'side', 6),
  ('3d-villa',  'Villa party',         'Your house, pool, friends',     '3D', '/games/3d/villa.webp',  'https://sefaco.xyz/3d', 'side', 7),
  ('3d-online', 'Play online',         'Real players, voice',           '3D', '/games/3d/online.webp', 'https://sefaco.xyz/3d', 'side', 8)
) as v(id, name, description, category, image, url, place, pos)
where not exists (select 1 from public.games);
notify pgrst, 'reload schema';
