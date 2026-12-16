-- Sites bloqués par les admins : tout lien vers eux devient non cliquable, avec la raison donnée.
create table if not exists public.blocked_domains (
  domain     text primary key,
  reason     text,
  added_by   text,
  created_at timestamptz not null default now()
);
alter table public.blocked_domains enable row level security;
revoke all on public.blocked_domains from anon, authenticated;
