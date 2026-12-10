-- Tips en $WARREN sur les commentaires (réponses aux posts)
ALTER TABLE public.warren_tips ADD COLUMN IF NOT EXISTS reply_id uuid;
CREATE INDEX IF NOT EXISTS warren_tips_reply_idx ON public.warren_tips (reply_id) WHERE reply_id IS NOT NULL;
