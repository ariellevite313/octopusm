#!/usr/bin/env bash
# Installe « Continuer avec OMdotfun » sur aidocircle.com (même serveur). Sauvegarde, vérifie, revient en arrière si besoin.
# Usage : bash scripts/deploy-aido.sh [dossier du site Aido]
set -euo pipefail
cd "$(dirname "$0")/.."
ZIP="$PWD/deploy/aido/aido-omdotfun.zip"
DIR="${1:-}"
if [ -z "$DIR" ]; then
  # Le dossier vient de la configuration nginx du domaine
  for f in $(grep -rlE "server_name[^;]*aidocircle\.com" /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null || true); do
    while read -r d; do [ -f "$d/js/ui-pin.js" ] && DIR="$d" && break 2; done < <(sed -nE 's/^[[:space:]]*root[[:space:]]+"?([^";]+)"?;.*/\1/p' "$f" | sort -u)
  done
fi
[ -n "$DIR" ] && [ -f "$DIR/index.html" ] && [ -f "$DIR/js/ui-pin.js" ] || { echo "STOP : dossier du site Aido introuvable. Rien n'a changé. Relance avec : bash scripts/deploy-aido.sh /chemin/du/site"; exit 1; }
DIR="$(cd "$DIR" && pwd)"
echo "Site Aido : $DIR"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
python3 -m zipfile -e "$ZIP" "$TMP"
SAVE="/root/sauvegardes-aido/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$SAVE"; chmod 700 /root/sauvegardes-aido
cp -p "$DIR/index.html" "$SAVE/"; [ -f "$DIR/js/ui-om.js" ] && cp -p "$DIR/js/ui-om.js" "$SAVE/" || true
# La page en ligne est complétée, pas remplacée : tes changements récents restent
python3 - "$DIR/index.html" "$TMP/index.new" <<'P'
import sys
s = open(sys.argv[1], encoding="utf-8").read()
if "js/ui-om.js" not in s:
    a = '<script src="js/ui-pin.js"></script>'
    if s.count(a) != 1: sys.exit("STOP : la page Aido a changé (ui-pin.js introuvable). Rien n'a changé.")
    s = s.replace(a, a + '\n<script src="js/ui-om.js"></script>')
if "Content-Security-Policy" in s and "frame-src" not in s:
    if s.count("object-src 'none';") != 1: sys.exit("STOP : règle de sécurité de la page non reconnue. Rien n'a changé.")
    s = s.replace("object-src 'none';", "frame-src https://auth.privy.io https://*.privy.io; object-src 'none';")
open(sys.argv[2], "w", encoding="utf-8").write(s)
P
mkdir -p "$DIR/js/om" "$DIR/assets"
cp "$TMP"/js/om/* "$DIR/js/om/"; cp "$TMP"/assets/*.png "$DIR/assets/"; cp "$TMP/js/ui-om.js" "$DIR/js/ui-om.js"
# cat garde le propriétaire et les droits de la page
cat "$TMP/index.new" > "$DIR/index.html"
chown -R --reference="$DIR/js/ui-pin.js" "$DIR/js/om" "$DIR/js/ui-om.js" "$DIR"/assets/om-logo.png "$DIR"/assets/s-github.png "$DIR"/assets/s-twitch.png
chmod 755 "$DIR/js/om"; chmod 644 "$DIR"/js/om/* "$DIR/js/ui-om.js" "$DIR"/assets/om-logo.png "$DIR"/assets/s-github.png "$DIR"/assets/s-twitch.png
ok=1
for u in "" js/ui-om.js js/om/login.js assets/om-logo.png; do
  c="$(curl -s -o /dev/null -m 20 -w '%{http_code}' "${AIDO_URL:-https://aidocircle.com}/$u" || true)"; echo "  /$u : $c"; [ "$c" = 200 ] || ok=0
done
if [ "$ok" = 0 ]; then cat "$SAVE/index.html" > "$DIR/index.html"; [ -f "$SAVE/ui-om.js" ] && cp -p "$SAVE/ui-om.js" "$DIR/js/ui-om.js"; echo "PROBLÈME : l'ancienne page Aido est remise en place. Envoie-moi ce texte."; exit 1; fi
echo "Aido est à jour. Sauvegarde : $SAVE"
