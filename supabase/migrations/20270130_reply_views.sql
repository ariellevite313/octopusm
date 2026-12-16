-- Vues des commentaires (comme sur X) : une vue unique par wallet ou par IP
alter table post_replies add column if not exists view_count int not null default 0;
create table if not exists post_reply_views (
  reply_id   uuid not null references post_replies(id) on delete cascade,
  viewer     text not null,
  created_at timestamptz not null default now(),
  primary key (reply_id, viewer)
);
alter table post_reply_views enable row level security;
