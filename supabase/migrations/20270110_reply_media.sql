-- Réponses façon Threads : une réponse peut porter des images ou un GIF (adresses publiques)
alter table public.post_replies add column if not exists images text[] not null default '{}';
