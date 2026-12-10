-- Cashback $WARREN : état « sending » posé AVANT l'envoi on-chain, pour ne jamais payer deux fois
-- (deux passages en même temps, confirmation perdue, coupure du serveur).
ALTER TABLE public.warren_cashback DROP CONSTRAINT IF EXISTS warren_cashback_status_check;
ALTER TABLE public.warren_cashback ADD CONSTRAINT warren_cashback_status_check CHECK (status IN ('pending', 'sending', 'paid'));
ALTER TABLE public.warren_cashback ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
CREATE INDEX IF NOT EXISTS warren_cashback_sending_idx ON public.warren_cashback (status) WHERE status = 'sending';

-- Notifications : index de dédoublonnage d'origine (avec « ref »). Un pourboire met sa signature dans « ref »,
-- donc deux pourboires du même envoyeur restent deux notifications.
DROP INDEX IF EXISTS uq_notifications_dedupe;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedupe ON public.notifications
  (wallet, kind, actor, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(ref, ''));
