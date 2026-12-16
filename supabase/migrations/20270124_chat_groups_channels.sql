-- Groupes (discussion à plusieurs) et chaînes de diffusion (seuls les admins publient), comme Telegram.
-- Créés par les comptes vérifiés (1000 Omero ou plus). Rejoints par lien d'invitation.
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('group', 'channel')),
  name text not null,
  description text,
  avatar_url text,
  owner text not null,
  member_count integer not null default 1,
  last_message_at timestamptz not null default now(),
  last_text text,
  created_at timestamptz not null default now()
);
create index if not exists chats_owner_idx on public.chats (owner);

create table if not exists public.chat_members (
  chat_id uuid not null references public.chats (id) on delete cascade,
  wallet text not null,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (chat_id, wallet)
);
create index if not exists chat_members_wallet_idx on public.chat_members (wallet);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  sender text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_chat_idx on public.chat_messages (chat_id, created_at desc);

-- Réservé au serveur (routes /api/chats) : aucune lecture ni écriture depuis le navigateur.
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_messages enable row level security;
revoke all on public.chats, public.chat_members, public.chat_messages from anon, authenticated;
