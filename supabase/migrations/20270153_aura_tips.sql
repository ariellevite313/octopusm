-- Pourboires en $AURA : même principe que warren_tips, dans une table à part (les totaux $WARREN ne doivent jamais les compter).
CREATE TABLE IF NOT EXISTS public.aura_tips (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sig        text NOT NULL UNIQUE,
  sender     text NOT NULL,
  recipient  text NOT NULL,
  amount     numeric NOT NULL,
  post_id    uuid,
  reply_id   uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS aura_tips_recipient_idx ON public.aura_tips (recipient, created_at DESC);
CREATE INDEX IF NOT EXISTS aura_tips_post_idx ON public.aura_tips (post_id);
ALTER TABLE public.aura_tips ENABLE ROW LEVEL SECURITY;
