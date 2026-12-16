-- Ambassadeurs : grades jusqu'à 50 % des frais, et paiement automatique en USDC (cron /api/cron/ambassador-payouts)

-- 1. Le garde-fou passe de 20 % à 50 % des frais de la plateforme (grade Diamond)
create or replace function award_trade_reward(
  p_kind text, p_tx text, p_beneficiary text, p_trader text, p_token uuid,
  p_chain text, p_volume numeric, p_fee numeric, p_amount numeric
) returns boolean
language plpgsql security definer set search_path = public as $$
declare ok boolean;
begin
  if p_amount is null or p_amount <= 0 then return false; end if;
  if p_kind <> 'cashback' and p_beneficiary = p_trader then return false; end if;
  if p_kind = 'cashback' and p_beneficiary <> p_trader then return false; end if;
  -- Garde-fou : un gain ne dépasse jamais 50 % des frais de la plateforme sur ce trade
  if p_fee is null or p_fee <= 0 or p_amount > p_fee * 0.5 then return false; end if;
  insert into trade_rewards (kind, tx_id, beneficiary, trader, token_id, chain, volume_usd, platform_fee_usd, amount_usdc)
  values (p_kind, p_tx, p_beneficiary, p_trader, p_token, p_chain, p_volume, p_fee, p_amount)
  on conflict (kind, tx_id) do nothing;
  get diagnostics ok = row_count;
  if not ok then return false; end if;
  insert into referral_commissions (referrer_wallet, referred_wallet, amount_usdc, amount_clt)
  values (p_beneficiary, 'trade:' || p_kind || ':' || p_tx, p_amount, 0);
  return true;
end $$;
revoke all on function award_trade_reward(text, text, text, text, uuid, text, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function award_trade_reward(text, text, text, text, uuid, text, numeric, numeric, numeric) to service_role;

-- 2. Suivi du paiement automatique de chaque gain
alter table trade_rewards add column if not exists payout_status text check (payout_status in ('sending', 'paid'));
alter table trade_rewards add column if not exists payout_sig text;
alter table trade_rewards add column if not exists claimed_at timestamptz;
alter table trade_rewards add column if not exists paid_at timestamptz;
create index if not exists idx_trade_rewards_unpaid on trade_rewards (beneficiary) where kind = 'referral' and payout_status is null;

-- 3. Notification « paiement envoyé »
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('follow', 'mention', 'reply', 'like', 'repost', 'quote', 'reply_like', 'reply_reply', 'tip', 'chill',
                  'weekly_box', 'ambassador', 'price_alert', 'wallet_trade', 'rug_alert', 'referral_gain', 'referral_recap', 'app_review',
                  'nft', 'warren', 'security', 'payout')) NOT VALID;
