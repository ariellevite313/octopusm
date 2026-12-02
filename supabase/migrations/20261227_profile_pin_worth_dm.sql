-- Profil : post épinglé, historique de la valeur du wallet, messagerie privée entre abonnés mutuels.
-- Idempotent. Tables lues et écrites seulement par le serveur (clé service) : RLS activé, aucune règle publique.

-- 1. Post épinglé en haut du profil
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS pinned_post_id uuid REFERENCES public.posts (id) ON DELETE SET NULL;

-- 2. Valeur du wallet en dollars, relevée au plus une fois par heure, pour le graphique du profil
CREATE TABLE IF NOT EXISTS public.wallet_worth_snapshots (
  wallet text        NOT NULL,
  at     timestamptz NOT NULL DEFAULT now(),
  usd    numeric     NOT NULL,
  PRIMARY KEY (wallet, at)
);
CREATE INDEX IF NOT EXISTS idx_wallet_worth_wallet_at ON public.wallet_worth_snapshots (wallet, at DESC);
ALTER TABLE public.wallet_worth_snapshots ENABLE ROW LEVEL SECURITY;

-- 3. Messagerie privée : une conversation par paire de wallets (a < b), messages texte
CREATE TABLE IF NOT EXISTS public.dm_conversations (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  a               text        NOT NULL,
  b               text        NOT NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_text       text,
  last_sender     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dm_pair_order CHECK (a < b),
  CONSTRAINT dm_pair_unique UNIQUE (a, b)
);
CREATE INDEX IF NOT EXISTS idx_dm_conv_a ON public.dm_conversations (a, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_conv_b ON public.dm_conversations (b, last_message_at DESC);
ALTER TABLE public.dm_conversations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.dm_messages (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid        NOT NULL REFERENCES public.dm_conversations (id) ON DELETE CASCADE,
  sender          text        NOT NULL,
  body            text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  read_at         timestamptz
);
CREATE INDEX IF NOT EXISTS idx_dm_messages_conv ON public.dm_messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_messages_unread ON public.dm_messages (conversation_id) WHERE read_at IS NULL;
ALTER TABLE public.dm_messages ENABLE ROW LEVEL SECURITY;

-- 4. Chacun choisit s'il accepte les messages privés (oui par défaut)
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS dm_open boolean NOT NULL DEFAULT true;
