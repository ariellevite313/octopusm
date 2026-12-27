-- Chaîne OMERS (actualités d'OM) : visible par tout le monde, et tous les comptes y sont abonnés, les nouveaux aussi.
-- Seule cette chaîne est concernée, pas les autres chaînes du même créateur. Qui la quitte n'y est pas remis.
-- Peut être relancé sans effet.
create or replace function public.omers_channel() returns uuid language sql immutable as $$
  select '375c2ad0-d1c5-44a8-aba3-661afe114645'::uuid
$$;

-- Nouveau compte : abonné aux chaînes du compte officiel, et à OMERS
create or replace function public.on_wallet_join_official() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.address is null or new.address = official_channel_owner() or coalesce(to_jsonb(new) ->> 'ai_owner', '') <> '' then return new; end if;
  -- Une erreur ici ne doit jamais empêcher la création d'un compte
  begin
    with added as (
      insert into chat_members (chat_id, wallet, role, last_read_at)
      select c.id, chat_wallet(new.address), 'member', timestamptz '2000-01-01' from chats c
      where c.kind = 'channel' and (c.owner = official_channel_owner() or c.id = omers_channel())
      on conflict do nothing returning chat_id
    )
    update chats set member_count = member_count + 1 where id in (select chat_id from added);
  exception when others then
    raise warning 'official channel join: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.on_wallet_join_official() from public, anon, authenticated;

-- Comptes existants : abonnés une seule fois
do $$ begin
  if exists (select 1 from chats where id = omers_channel() and kind = 'channel')
    and not exists (select 1 from chat_members where chat_id = omers_channel() and last_read_at = timestamptz '2000-01-01') then
    insert into chat_members (chat_id, wallet, role, last_read_at)
    select distinct omers_channel(), chat_wallet(w.address), 'member', timestamptz '2000-01-01'
    from wallets w
    where w.address is not null and coalesce(to_jsonb(w) ->> 'ai_owner', '') = ''
    on conflict do nothing;
    update chats set member_count = (select count(*) from chat_members where chat_id = omers_channel()) where id = omers_channel();
  end if;
end $$;
