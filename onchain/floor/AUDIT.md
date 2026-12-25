# OM Floor, dossier pour l'audit externe

Programme : `program/src/lib.rs` (handlers), `program/src/sim.rs` (modèle de la comptabilité, utilisé par le fuzz seulement ; à comparer ligne à ligne avec lib.rs),
`program/src/math.rs` (formules pures). Rien n'est déployé.

## Modèle de menace

Hypothèses :
- Le multisig (authority) est honnête mais peut perdre une clé ; il ne doit jamais pouvoir sortir d'argent vers lui-même.
- Le robot (pauser) peut être compromis ; sa seule arme doit être la pause, limitée dans le temps.
- Un participant peut voir son wallet volé ; le programme ne peut pas le distinguer du vrai propriétaire.
- Un attaquant peut appeler n'importe quelle instruction, avec n'importe quels comptes, dans n'importe quel ordre.

## Garanties visées (à confirmer par l'audit)

1. Aucune instruction n'accepte d'adresse de destination libre.
   - refund : `has_one = owner` sur le reçu, `close = owner`.
   - claim : tokens frappés vers le compte du propriétaire du reçu.
   - redeem : le signataire brûle ses tokens et reçoit sur son propre compte.
   - release : `has_one = creator`, versé au créateur enregistré à `propose`.
2. `check_vault` : le solde réel du coffre est lu avant ET après chaque sortie ; un écart renvoie `BrokenAccounting`.
3. Le plancher par token ne baisse jamais : contrôle `floor*tokens0 >= floor0*tokens` après chaque redeem.
4. Limite de sortie : `out_left` borne les rachats à 10 % par fenêtre glissante de 24 h (25 cases d'une heure).
5. Séparation des pouvoirs : `authority` (valide, pause longue, recover) ne signe aucun transfert sortant ;
   `pauser` ne peut que `pause`, 3 jours, avec un délai de 7 jours entre deux.
6. `recover` ne paie personne : il recale `held`/`floor` sur le solde réel, marque `recovered`, sans retour arrière.
7. Une seule frappe de tokens : `claim`, bornée par `tokens` (total vendu) ; pas de clé de gel sur le mint.

## Ce qui a été testé ici (ne remplace pas un audit)

- `math.rs` : 5 M+ tirages par formule.
- `program/tests/fuzz.rs` : sur le modèle sim.rs, pas sur le programme compilé : 30 M d'opérations, 12,7 M en mode attaque (10,1 M refusées), 207 k contrôles du plancher. Invariants vérifiés après
  CHAQUE opération : conservation de l'argent, coffre suffisant, plancher non décroissant, pas de débordement,
  annulation atomique sur échec (comme une transaction Solana).

## Ce que l'audit externe doit encore couvrir (non testé ici)

- Couche comptes Anchor sur un vrai moteur (litesvm/mollusk ou solana-test-validator) : signatures, PDA, autorités,
  init_if_needed, comptes substitués, programmes substitués.
- `init_config` : la contrainte sur l'upgrade authority et le programdata.
- Rejeu, ordonnancement, et interactions avec le SPL Token program (CPI).
- Précision des arrondis aux bornes réelles (prix, décimales).
- Revue économique : le modèle de plancher et de frais tient-il sous pression du marché.

## Points connus à trancher avant production

- Plafond global jamais supérieur au fonds de secours disponible.
- Autorité = multisig Squads réel ; robot sur une clé séparée et surveillée.
- Avis juridique sur la promesse de rachat (produit financier selon les pays).
