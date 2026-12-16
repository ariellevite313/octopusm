-- Identifiants @ uniques, sans tenir compte des majuscules (« Omero » et « omero » sont le même identifiant).
-- 1. Identifiants vides : retirés.
update public.wallets set username = null where username is not null and btrim(username) = '';
-- 2. Doublons déjà présents : le plus ancien garde l'identifiant, les autres reçoivent un suffixe tiré de leur adresse.
with ranked as (
  select address, username,
         row_number() over (partition by lower(username) order by first_connected_at nulls last, address) as n
  from public.wallets where username is not null
)
update public.wallets w
set username = left(r.username, 24) || '_' || lower(left(regexp_replace(w.address, '^0x', ''), 5))
from ranked r
where w.address = r.address and r.n > 1;
-- 3. Garde-fou dans la base : deux identifiants identiques deviennent impossibles.
create unique index if not exists wallets_username_lower_uniq on public.wallets (lower(username)) where username is not null;
-- Contrôle : doit renvoyer 0
select count(*) as doublons from (select lower(username) from public.wallets where username is not null group by 1 having count(*) > 1) d;
