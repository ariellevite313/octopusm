-- Page Gaming : nombre de parties lancées depuis OM, par jeu. Aucun wallet ni adresse IP gardé.
-- Peut être relancé sans effet.
create table if not exists public.game_plays (
  game       text primary key,
  plays      bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.game_plays enable row level security;
revoke all on public.game_plays from anon, authenticated;
grant all on public.game_plays to service_role;

create or replace function public.game_play(p_game text) returns void
language sql security definer set search_path = public as $$
  insert into public.game_plays (game, plays) values (p_game, 1)
  on conflict (game) do update set plays = game_plays.plays + 1, updated_at = now();
$$;
revoke all on function public.game_play(text) from public, anon, authenticated;
grant execute on function public.game_play(text) to service_role;
notify pgrst, 'reload schema';
