-- Réseau Ink dans le Terminal : ses swaps s'enregistrent comme ceux des autres réseaux.
alter table public.swaps drop constraint if exists swaps_chain_check;
alter table public.swaps add constraint swaps_chain_check check (chain in ('solana', 'arc', 'base', 'bnb', 'hyperliquid', 'ethereum', 'arbitrum', 'polygon', 'avalanche', 'ink'));
