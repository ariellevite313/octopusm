-- Scénarios des primes de niveaux (à lancer après la migration 20270156 sur une base de test)
do $$
declare c uuid; r level_claims;
begin
  assert claim_level_rewards('a', 19, -1, 'usdc') is null, 'sous le premier seuil';
  assert claim_level_rewards('a', 20, -1, 'usdc') is null, '1 dollar : trop peu';
  assert claim_level_rewards('a', 200, -1, 'usdc') is null, '6 dollars : on attend 10';
  c := claim_level_rewards('a', 400, -1, 'usdt'); select * into r from level_claims where id = c;
  assert r.levels = array[0,1,2] and r.amount_usd = 16 and r.status = 'ready' and r.coin = 'usdt', 'trois premiers niveaux';
  assert claim_level_rewards('a', 3000, -1, 'usdc') is null, 'une seule demande ouverte';
  update level_claims set status = 'paid' where id = c;
  assert claim_level_rewards('a', 400, -1, 'usdc') is null, 'jamais deux fois le même niveau';
  c := claim_level_rewards('a', 34000, -1, 'usdc'); select * into r from level_claims where id = c;
  assert r.levels = array[3,4,5,6] and r.amount_usd = 1654 and r.status = 'review', 'accord de l''admin à partir de 1 000';
  update level_claims set status = 'rejected' where id = c;
  assert claim_level_rewards('a', 34000, -1, 'usdc') is null, 'refusé : pas redemandé';
  assert claim_level_rewards('b', 400, 2, 'usdc') is null, 'niveaux d''avant le lancement : pas de prime';
  c := claim_level_rewards('b', 2500, 2, 'usdc'); select * into r from level_claims where id = c;
  assert r.levels = array[3] and r.amount_usd = 100, 'seulement le niveau atteint après';
  c := claim_level_rewards('d', 53200000, -1, 'usdc'); select * into r from level_claims where id = c;
  assert r.has_gift and r.status = 'review' and r.amount_usd = 556166, 'tous les niveaux';
  assert claim_level_rewards('e', 400, -1, 'btc') is null, 'monnaie inconnue';
  assert claim_level_rewards(null, 400, -1, 'usdc') is null, 'sans compte';
  raise notice 'earning levels: ok';
end $$;
