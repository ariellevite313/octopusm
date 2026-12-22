#!/usr/bin/env bash
# Tâches planifiées du site.
#   bash scripts/cron/setup.sh                        regarde seulement ce qui est planifié ou manquant (ne change rien)
#   bash scripts/cron/setup.sh --ajouter              ajoute les tâches manquantes (sauf celles qui envoient de l'argent)
#   bash scripts/cron/setup.sh --ajouter --paiements  ajoute aussi les paiements automatiques
# N'affiche jamais le contenu de la crontab ni un secret : seulement le nom des tâches.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/../.." && pwd)"
ADD=0; PAY=0
for a in "$@"; do case "$a" in --ajouter) ADD=1;; --paiements) PAY=1;; *) echo "Option inconnue : $a"; exit 1;; esac; done

# crontab -l échoue aussi quand elle est vide : on ne continue que si c'est bien « no crontab »
if ! CUR=$(crontab -l 2>/tmp/om-cron-err.$$); then
  grep -qi "no crontab" /tmp/om-cron-err.$$ || { rm -f /tmp/om-cron-err.$$; echo "Impossible de lire la crontab, rien n'a été changé."; exit 1; }
  CUR=""
fi
rm -f /tmp/om-cron-err.$$
# Aussi les fichiers de /etc et les minuteurs systemd, pour ne rien planifier deux fois
ELSE=$(cat /etc/crontab /etc/cron.d/* /etc/systemd/system/*.service /etc/systemd/system/*.timer 2>/dev/null || true)
ACTIVE=$(printf '%s\n%s\n' "$CUR" "$ELSE" | grep -vE '^[[:space:]]*#' || true)

NEW=""; MISS=0
while IFS='|' read -r WHEN JOB TYPE; do
  WHEN=$(echo "$WHEN" | sed 's/[[:space:]]*$//' ); JOB=$(echo "$JOB" | tr -d ' '); TYPE=$(echo "$TYPE" | tr -d ' ')
  if grep -qE "(api/cron/|cron/run\.sh )$JOB([^a-z-]|$)" <<<"$ACTIVE"; then echo "planifiée   $JOB"; continue; fi
  if grep -qE "(api/cron/|cron/run\.sh )$JOB([^a-z-]|$)" <<<"$CUR"; then echo "désactivée  $JOB (ligne mise en commentaire, laissée telle quelle)"; continue; fi
  if [ "$TYPE" = "paiement" ] && [ "$PAY" = 0 ]; then echo "MANQUE      $JOB (envoie de l'argent : ajoutée seulement avec --paiements)"; continue; fi
  echo "MANQUE      $JOB"; MISS=$((MISS+1))
  NEW+="$WHEN bash $DIR/scripts/cron/run.sh $JOB >> /var/log/om-cron.log 2>&1"$'\n'
done < <(set -f; grep -vE '^(#|$)' "$DIR/scripts/cron/jobs.txt")

[ "$ADD" = 1 ] || { echo; echo "Rien n'a été changé. Pour ajouter les manquantes : bash scripts/cron/setup.sh --ajouter"; exit 0; }
[ "$MISS" -gt 0 ] || { echo; echo "Rien à ajouter."; exit 0; }
printf '%s%s' "${CUR:+$CUR$'\n'}" "$NEW" | crontab -
echo; echo "$MISS tâche(s) ajoutée(s). Les erreurs s'écrivent dans /var/log/om-cron.log"
