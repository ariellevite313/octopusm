-- À lancer sur une base vide : base minimale, 20270124, 20270154, puis les scénarios.
\set ON_ERROR_STOP on
do $$ declare c uuid; o text := '8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks'; begin
  assert (select count(*) from chat_members) = 0, 'rien avant la chaîne';
  -- Le compte officiel crée une chaîne : tout le monde y est, sauf l'IA
  insert into chats (kind, name, owner) values ('channel', 'OM', o) returning id into c;
  insert into chat_members (chat_id, wallet, role) values (c, o, 'owner');
  assert (select count(*) from chat_members where chat_id = c) = 4, 'comptes existants abonnés';
  assert exists (select 1 from chat_members where wallet = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd'), 'adresse EVM en minuscules';
  assert not exists (select 1 from chat_members where wallet = 'IA'), 'pas les IA';
  assert (select member_count from chats where id = c) = 4, 'compteur exact';
  assert (select role from chat_members where wallet = o) = 'owner', 'créateur';
  -- Nouveau compte
  insert into wallets (address) values ('NEW');
  assert exists (select 1 from chat_members where chat_id = c and wallet = 'NEW' and role = 'member'), 'nouveau compte abonné';
  assert (select member_count from chats where id = c) = 5, 'compteur +1';
  -- Il quitte, puis se reconnecte : pas remis de force
  delete from chat_members where wallet = 'NEW';
  insert into wallets (address) values ('NEW') on conflict (address) do update set address = excluded.address;
  assert not exists (select 1 from chat_members where wallet = 'NEW'), 'pas remis';
  -- Les autres chaînes et groupes ne changent pas
  insert into chats (kind, name, owner) values ('channel', 'X', 'A'), ('group', 'G', o);
  assert (select count(*) from chat_members m join chats x on x.id = m.chat_id where x.name in ('X', 'G')) = 0, 'autres chats intacts';
  -- Une panne n'empêche pas la création d'un compte
  alter table chat_members rename to cm_off;
  insert into wallets (address) values ('SAFE');
  assert exists (select 1 from wallets where address = 'SAFE'), 'compte créé malgré la panne';
  alter table cm_off rename to chat_members;
  raise notice 'official channel: ok';
end $$;
