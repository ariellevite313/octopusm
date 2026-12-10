-- Squad ouverte à tous : on la rejoint sans détenir le token.
ALTER TABLE public.squads ADD COLUMN IF NOT EXISTS open_join boolean NOT NULL DEFAULT false;

-- Seulement la squad Warren existante (la plus récente visible), pas les futures.
UPDATE public.squads SET open_join = true
WHERE id = (
  SELECT id FROM public.squads
  WHERE mint = 'F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4' AND hidden = false
  ORDER BY created_at DESC LIMIT 1
);

SELECT id, name, open_join FROM public.squads WHERE open_join;
