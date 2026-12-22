#!/usr/bin/env bash
# Lance une tâche du site : bash scripts/cron/run.sh <nom>. Le secret est lu dans le fichier d'environnement du site
# et passé à curl par l'entrée standard : il n'apparaît ni à l'écran, ni dans la crontab, ni dans la liste des processus.
set -euo pipefail
cd "$(dirname "$0")/../.."
JOB="${1:?nom de la tâche manquant}"
[[ "$JOB" =~ ^[a-z-]+$ ]] || { echo "Nom invalide"; exit 1; }
SECRET=""
# Même ordre de priorité que Next.js
for f in .env.production.local .env.local .env.production .env; do
  [ -f "$f" ] || continue
  SECRET=$(sed -nE 's/^[[:space:]]*(export[[:space:]]+)?CRON_SECRET[[:space:]]*=[[:space:]]*//p' "$f" | tail -n 1 | tr -d '\r' | sed -E "s/^\"(.*)\"[[:space:]]*$/\1/; s/^'(.*)'[[:space:]]*$/\1/; s/[[:space:]]+$//")
  [ -n "$SECRET" ] && break
done
[ -n "$SECRET" ] || { echo "$(date -u +%FT%TZ) $JOB : CRON_SECRET introuvable dans les fichiers .env du site"; exit 1; }
# Une seule exécution à la fois par tâche
exec 9>"/tmp/om-cron-$JOB.lock"
flock -n 9 || exit 0
CODE=$(printf 'header = "Authorization: Bearer %s"\n' "$SECRET" | curl -sS -K - -m 280 -o /dev/null -w '%{http_code}' "${OM_URL:-http://127.0.0.1:3000}/api/cron/$JOB") || CODE="injoignable"
[ "$CODE" = "200" ] || { echo "$(date -u +%FT%TZ) $JOB : réponse $CODE"; exit 1; }
[ -z "${VERBOSE:-}" ] || echo "$JOB : OK"
