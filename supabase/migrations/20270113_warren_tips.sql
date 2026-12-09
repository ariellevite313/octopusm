-- Pourboires en $WARREN : transferts on-chain signés par l'envoyeur, vérifiés puis enregistrés ici (historique et totaux).
CREATE TABLE IF NOT EXISTS public.warren_tips (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sig        text NOT NULL UNIQUE,
  sender     text NOT NULL,
  recipient  text NOT NULL,
  amount     numeric NOT NULL,
  post_id    uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS warren_tips_recipient_idx ON public.warren_tips (recipient, created_at DESC);
CREATE INDEX IF NOT EXISTS warren_tips_post_idx ON public.warren_tips (post_id);
ALTER TABLE public.warren_tips ENABLE ROW LEVEL SECURITY;

-- Notification « a reçu des $WARREN »
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('follow', 'mention', 'reply', 'like', 'repost', 'quote', 'reply_like', 'reply_reply', 'tip', 'chill',
                  'weekly_box', 'ambassador', 'price_alert', 'wallet_trade', 'rug_alert', 'referral_gain', 'referral_recap', 'app_review',
                  'nft', 'warren')) NOT VALID;
