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
  last_sender text,
  pinned_id uuid,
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

-- Réactions sur les messages (comme Telegram) : cœur, feu, rire, pouce
create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  wallet text not null,
  kind text not null check (kind in ('heart', 'fire', 'laugh', 'up')),
  created_at timestamptz not null default now(),
  primary key (message_id, wallet, kind)
);

-- Réservé au serveur (routes /api/chats) : aucune lecture ni écriture depuis le navigateur.
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;
revoke all on public.chats, public.chat_members, public.chat_messages, public.chat_reactions from anon, authenticated;
-- Si la table chats existait déjà
alter table public.chats add column if not exists pinned_id uuid;
alter table public.chats add column if not exists last_sender text;
