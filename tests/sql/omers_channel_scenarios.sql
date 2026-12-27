-- À lancer sur une base vide : base minimale, 20270124, 20270154, la chaîne OMERS et des comptes, puis 20270159 deux fois.
\set ON_ERROR_STOP on
do $$ declare c uuid := '375c2ad0-d1c5-44a8-aba3-661afe114645'; begin
  assert (select count(*) from chat_members where chat_id = c) = 4, 'créateur + 3 comptes, pas les IA';
  assert (select member_count from chats where id = c) = 4, 'compteur exact';
  assert (select role from chat_members where chat_id = c and wallet = 'EsR6') = 'owner', 'le créateur reste créateur';
  -- Nouveau compte
  insert into wallets (address) values ('NEW');
  assert exists (select 1 from chat_members where chat_id = c and wallet = 'NEW'), 'nouveau compte abonné';
  assert (select member_count from chats where id = c) = 5, 'compteur +1';
  -- L'autre chaîne du même créateur ne change pas
  assert (select count(*) from chat_members m join chats x on x.id = m.chat_id where x.name = 'AUTRE') = 0, 'autre chaîne intacte';
  delete from chat_members where chat_id = c and wallet = 'A';
  raise notice 'omers channel: ok';
end $$;
