-- À côté du nom : un token OU une squad (comme le token recommandé)
alter table wallets add column if not exists featured_squad_id uuid references squads(id) on delete set null;
