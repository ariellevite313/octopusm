# OM Floor, levée de fonds avec coffre (BROUILLON, PAS EN LIGNE)

Programme Solana (Anchor) pour une prévente à prix fixe où une part de l'argent reste dans un coffre.
Chacun peut rendre ses tokens contre sa part du coffre, à tout moment. Rien n'est déployé.

## Les règles que le programme fait respecter, sans exception (OM compris)

1. Aucune instruction ne reçoit d'adresse de destination libre. L'argent ne peut aller qu'au wallet qui a payé
   (remboursement), au wallet qui détient et brûle ses tokens (rachat), ou au créateur validé avant la vente (sa part).
2. Avant et après chaque sortie, le coffre réel est comparé au montant attendu. Un écart bloque tout (`check_vault`).
3. Le prix plancher par token ne baisse jamais après un rachat (contrôle indépendant du calcul).
4. Pas plus de 10 % du coffre ne peut sortir sur n'importe quelle fenêtre de 24 h (ou 100 USDC pour les petits coffres).
5. Deux clés séparées : le multisig (valide, pause, mode remboursement) ne peut pas sortir d'argent ; le robot ne peut que
   mettre en pause, pour 3 jours, et pas en continu.
6. Le mode remboursement (`recover`) ne paie personne : il recale les comptes sur l'argent réellement présent.
7. Les tokens n'ont pas de clé de gel ; la seule création de tokens est la livraison de la prévente, bornée par le total vendu.

## Ce qui a été testé ici

- `math.rs` : plus de 5 millions de tirages sur chaque formule (remboursement, rachat, limite 24 h, vesting).
- `program/tests/fuzz.rs` : 30 millions d'opérations au hasard sur un MODÈLE de la comptabilité (sim.rs). lib.rs partage
  les formules (math.rs) et les constantes, mais n'appelle pas sim.rs : ses handlers eux-mêmes n'ont pas été exécutés. Sur
  12,7 millions d'opérations tirées en mode attaque, 10,1 millions refusées, les autres acceptées sans casser une règle. Vérifié après chaque opération : conservation de l'argent, coffre suffisant,
  plancher par token qui ne baisse jamais (207 000 contrôles), pas de débordement, annulation propre en cas d'échec.
- Le programme compile pour Solana (`cargo-build-sbf`).

## Ce qui N'EST PAS encore fait, et reste nécessaire avant tout argent réel

- Deux audits externes indépendants et une prime aux chercheurs de failles.
- Tests sur le réseau de test avec le vrai moteur Solana (litesvm/mollusk), couche comptes (signatures, PDA, autorités).
- Avis juridique sur la promesse de rachat.
- Multisig réel (Squads) comme autorité, robot de surveillance, page publique de vérification.
- Plafond global jamais supérieur à ce que le fonds de secours peut rembourser.

Ne pas déployer en production sans tout ce qui précède.
