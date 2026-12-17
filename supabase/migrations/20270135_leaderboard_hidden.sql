-- Wallets retirés des classements par un admin (ancien enregistrement d'un projet relancé, triche, doublon…). Idempotent.
CREATE TABLE IF NOT EXISTS public.leaderboard_hidden (
  wallet     text        PRIMARY KEY,
  reason     text,
  hidden_by  text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.leaderboard_hidden ENABLE ROW LEVEL SECURITY;  -- service role uniquement
