-- Bordures d'avatar gagnées en tradant sur OM : la bordure portée, et les chiffres de trading d'un wallet.
alter table public.wallets add column if not exists profile_border text;

-- Chiffres de trading sur OM (seulement les swaps qui paient les frais OM, 0,2 % au moins, et d'au moins 1 $)
create or replace function public.trade_border_stats(p_wallet text)
returns json language sql stable security definer set search_path = public as $$
  with s as (
    select * from public.swaps
    where lower(wallet) = lower(p_wallet)
      and coalesce(volume_usd, 0) >= 1
      and coalesce(fee_usd, 0) >= coalesce(volume_usd, 0) * 0.002
  )
  select json_build_object(
    'trades', count(*),
    'volume', coalesce(sum(volume_usd), 0),
    'tokens', count(distinct traded_mint),
    'maxTrade', coalesce(max(volume_usd), 0),
    'days', count(distinct (created_at at time zone 'utc')::date),
    'buys', count(*) filter (where side = 'buy'),
    'sells', count(*) filter (where side = 'sell'),
    'chains', count(distinct chain)
  ) from s;
$$;
revoke all on function public.trade_border_stats(text) from public, anon, authenticated;
