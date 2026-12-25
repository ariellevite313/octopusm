-- Chaîne officielle : les chaînes créées par le compte officiel réunissent tous les comptes.
-- 1. Il crée une chaîne -> tous les comptes existants y sont abonnés.
-- 2. Un compte est créé -> il est abonné tout de suite.
-- Qui quitte la chaîne n'y est pas remis : on n'abonne qu'à ces deux moments.
-- last_read_at est mis loin dans le passé : la chaîne n'a pas été ouverte, donc aucune fausse vue.
create or replace function public.official_channel_owner() returns text language sql immutable as $$
  select '8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks'::text
$$;

-- Adresse telle que l'application la lit (les adresses EVM sont en minuscules)
create or replace function public.chat_wallet(a text) returns text language sql immutable as $$
  select case when a ~ '^0x[0-9a-fA-F]{40}$' then lower(a) else a end
$$;

create or replace function public.fill_official_channel(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into chat_members (chat_id, wallet, role, last_read_at)
  select distinct p_chat, chat_wallet(w.address), 'member', timestamptz '2000-01-01'
  from wallets w
  where w.address is not null and w.address <> official_channel_owner()
    and coalesce(to_jsonb(w) ->> 'ai_owner', '') = ''
  on conflict do nothing;
  -- Le créateur est ajouté par l'application juste après : on le compte déjà
  update chats set member_count = (select count(*) from chat_members where chat_id = p_chat and wallet <> official_channel_owner()) + 1 where id = p_chat;
end $$;

create or replace function public.on_official_channel_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'channel' and new.owner = official_channel_owner() then
    begin
      perform fill_official_channel(new.id);
    exception when others then
      raise warning 'official channel fill: %', sqlerrm;
    end;
  end if;
  return new;
end $$;
drop trigger if exists official_channel_created on public.chats;
create trigger official_channel_created after insert on public.chats for each row execute function public.on_official_channel_created();

create or replace function public.on_wallet_join_official() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.address is null or new.address = official_channel_owner() or coalesce(to_jsonb(new) ->> 'ai_owner', '') <> '' then return new; end if;
  -- Une erreur ici ne doit jamais empêcher la création d'un compte
  begin
    with added as (
      insert into chat_members (chat_id, wallet, role, last_read_at)
      select c.id, chat_wallet(new.address), 'member', timestamptz '2000-01-01' from chats c where c.kind = 'channel' and c.owner = official_channel_owner()
      on conflict do nothing returning chat_id
    )
    update chats set member_count = member_count + 1 where id in (select chat_id from added);
  exception when others then
    raise warning 'official channel join: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists wallet_join_official on public.wallets;
create trigger wallet_join_official after insert on public.wallets for each row execute function public.on_wallet_join_official();

revoke all on function public.fill_official_channel(uuid), public.on_official_channel_created(), public.on_wallet_join_official() from public, anon, authenticated;

-- Chaînes officielles qui existent déjà et n'ont pas encore reçu tout le monde
do $$ declare c record; begin
  for c in select id from chats where kind = 'channel' and owner = official_channel_owner()
    and not exists (select 1 from chat_members m where m.chat_id = chats.id and m.last_read_at = timestamptz '2000-01-01') loop
    perform fill_official_channel(c.id);
  end loop;
end $$;
