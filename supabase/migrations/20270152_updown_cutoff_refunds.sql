-- 1. Remboursements dans le solde : un paiement arrivé après la fermeture d'un marché est rendu à la personne.
create table if not exists balance_refunds (
  tx_id          text        primary key,            -- transaction du paiement : un seul remboursement par paiement
  wallet_address text        not null,
  token          text        not null check (token in ('usdc', 'clawdtrust')),
  amount         numeric     not null check (amount > 0),
  reason         text        not null,
  created_at     timestamptz not null default now()
);
create index if not exists idx_balance_refunds_wallet on balance_refunds (wallet_address);
alter table balance_refunds enable row level security;
revoke all on table balance_refunds from public, anon, authenticated;
grant all on table balance_refunds to service_role;

-- 2. Up/Down : les mises ferment avant la fin du round (30 min avant pour 4 h, 2 h avant pour 24 h).
update updown_markets
   set closes_at = resolve_at - case duration_min when 1440 then interval '120 minutes' when 240 then interval '30 minutes' else (greatest(1, duration_min / 8) || ' minutes')::interval end
 where status = 'open' and resolve_at is not null;
