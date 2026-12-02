-- Wallets de KOL (influenceurs crypto) pour le filtre « KOL » de l'activité du Terminal.
-- Remplie depuis le classement public de kolscan.io (rafraîchi au plus toutes les 12 h), l'admin peut ajouter ou corriger.
CREATE TABLE IF NOT EXISTS public.kol_wallets (
  address     text        PRIMARY KEY,
  name        text,
  source      text        NOT NULL DEFAULT 'kolscan',
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.kol_wallets ENABLE ROW LEVEL SECURITY;
