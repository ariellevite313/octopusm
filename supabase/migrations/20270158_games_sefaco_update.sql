-- Sefaco a changé ses jeux (26 décembre 2026) : les anciens liens ouvrent son accueil. On met AURA CITY et VOLTRACK.
-- Ne fait rien si les anciens jeux ne sont plus là : un choix fait dans Admin > Games n'est jamais écrasé.
do $$
begin
  if exists (select 1 from public.games where url in ('https://sefaco.xyz/3d', 'https://sefaco.xyz/aventure', 'https://sefaco.xyz/combat', 'https://sefaco.xyz/course')) then
    insert into public.games (id, name, description, category, image, url, place, pos) values
      ('aura-city-game', 'Aura City', 'An open city: drive, work, buy a home, dance, and enter BLACKWOOD HOUSE if you dare.', 'Open city', '/games/aura-city-cover.webp', 'https://sefaco.xyz/aura-city/', 'main', 1),
      ('voltrack', 'VOLTRACK', 'Eleven circuits, eight rivals, real race cars. OMERO can take the wheel.', 'Racing', '/games/voltrack.webp', 'https://sefaco.xyz/aura-city/?jeu=gp', 'main', 2)
    on conflict (id) do nothing;
    update public.games set url = 'https://sefaco.xyz/aura-city/', updated_at = now() where id = 'aura-city' and url = 'https://sefaco.xyz/3d';
    delete from public.games where url in ('https://sefaco.xyz/3d', 'https://sefaco.xyz/aventure', 'https://sefaco.xyz/combat', 'https://sefaco.xyz/course');
  end if;
end $$;
