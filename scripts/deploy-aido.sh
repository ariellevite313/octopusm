#!/usr/bin/env bash
# Installe Aido 2.75.1 (corrections de sécurité) et « Continuer avec OMdotfun » sur aidocircle.com (même serveur).
# Sauvegarde tout le site, vérifie, et revient en arrière si besoin.
# Usage : bash scripts/deploy-aido.sh [dossier du site Aido]
# APK : si /root/aido.apk (2.75.1) est présent, il remplace celui du site. Sinon l'ancien reste.
set -euo pipefail
cd "$(dirname "$0")/.."
ZIP="$PWD/deploy/aido/aido-omdotfun.zip"
APK="${AIDO_APK:-/root/aido.apk}"; APK_MD5=31343321f1f8cf4195c8da3c38d32d03
URL="${AIDO_URL:-https://aidocircle.com}"; NGX="${AIDO_NGINX:-/etc/nginx}"
DIR="${1:-}"; CONF=""
for f in $(grep -rlE "server_name[^;]*[[:space:]](www\.)?aidocircle\.com" "$NGX/sites-enabled" "$NGX/conf.d" 2>/dev/null || true); do
  while read -r d; do
    if [ -f "$d/js/ui-pin.js" ]; then CONF="$(readlink -f "$f")"; [ -n "$DIR" ] || DIR="$d"; break 2; fi
  done < <(sed -nE 's/^[[:space:]]*root[[:space:]]+"?([^";]+)"?;.*/\1/p' "$f" | sort -u)
done
[ -n "$DIR" ] && [ -f "$DIR/index.html" ] && [ -f "$DIR/js/ui-pin.js" ] || { echo "STOP : dossier du site Aido introuvable. Rien n'a changé. Relance avec : bash scripts/deploy-aido.sh /chemin/du/site"; exit 1; }
DIR="$(cd "$DIR" && pwd)"
echo "Site Aido : $DIR"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/n"; python3 -m zipfile -e "$ZIP" "$TMP/n"
SAVE="${AIDO_SAVE:-/root/sauvegardes-aido}/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$SAVE"; chmod 700 "$(dirname "$SAVE")"
tar -czf "$SAVE/site.tgz" -C "$DIR" . ; [ -z "$CONF" ] || cp -p "$CONF" "$SAVE/nginx.conf"
# La page en ligne est complétée, pas remplacée : l'aperçu des liens (image, titre) reste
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
if "/llms.txt" not in s and s.count("</head>") == 1:
    s = s.replace("</head>", '<link rel="alternate" type="text/plain" href="/llms.txt">\n</head>')
open(sys.argv[2], "w", encoding="utf-8").write(s)
P
retour() {
  tar -xzf "$SAVE/site.tgz" -C "$DIR"; [ -s "$TMP/nouveaux" ] && (cd "$DIR" && xargs -d '\n' rm -f < "$TMP/nouveaux") || true
  if [ -n "$CONF" ] && ! cmp -s "$SAVE/nginx.conf" "$CONF"; then cat "$SAVE/nginx.conf" > "$CONF"; nginx -t >/dev/null 2>&1 && systemctl reload nginx || true; fi
  echo "PROBLÈME : l'ancien Aido est remis en place. Envoie-moi ce texte."; exit 1
}
(cd "$TMP/n" && find . -type f | sed 's|^\./||' | sort) > "$TMP/liste"
while read -r f; do [ -e "$DIR/$f" ] || echo "$f"; done < "$TMP/liste" > "$TMP/nouveaux"
trap 'echo "Erreur pendant la copie."; retour' ERR
cp -r "$TMP/n/." "$DIR/"
cat "$TMP/index.new" > "$DIR/index.html"
while read -r f; do
  chown --reference="$DIR/js/ui-pin.js" "$DIR/$f"; chmod 644 "$DIR/$f"
  d="$(dirname "$f")"; while [ "$d" != . ]; do chown --reference="$DIR/js/ui-pin.js" "$DIR/$d"; chmod 755 "$DIR/$d"; d="$(dirname "$d")"; done
done < "$TMP/liste"
if [ -f "$APK" ]; then
  if [ "$(md5sum "$APK" | cut -d' ' -f1)" = "$APK_MD5" ]; then
    cp "$APK" "$DIR/aido.apk"; echo '{"v":"2.75.1","mb":27.4}' > "$DIR/apk.json"; chown --reference="$DIR/js/ui-pin.js" "$DIR/aido.apk" "$DIR/apk.json"; chmod 644 "$DIR/aido.apk" "$DIR/apk.json"; echo "APK 2.75.1 installé."
  else echo "ATTENTION : $APK n'est pas l'APK 2.75.1 attendu. L'ancien APK reste."; fi
else echo "APK : $APK absent, l'ancien APK du site reste."; fi
# Protections du serveur : le site ne peut pas être affiché dans une page piégée ; relais Solana
if [ -n "$CONF" ]; then
  mkdir -p "$NGX/snippets"
  cat > "$NGX/snippets/aido-securite.conf" <<'N'
add_header X-Frame-Options "DENY" always;
add_header Content-Security-Policy "frame-ancestors 'none'" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Strict-Transport-Security "max-age=31536000" always;
rewrite ^/solrpc/?$ /solrpc.php last;
N
  if ! grep -q "aido-securite.conf" "$CONF"; then
    sed -i -E "s#^([[:space:]]*)(server_name[^;]*[[:space:]](www\.)?aidocircle\.com[^;]*;.*)#\1\2\n\1include $NGX/snippets/aido-securite.conf;#" "$CONF"
  fi
  if nginx -t >"$TMP/ngx" 2>&1; then systemctl reload nginx; echo "Protections du serveur : en place."
  else cat "$SAVE/nginx.conf" > "$CONF"; echo "ATTENTION : protections du serveur non ajoutées, ta configuration nginx est remise comme avant :"; tail -3 "$TMP/ngx"; fi
fi
trap - ERR
ok=1
for u in "" js/chain.js js/ui-om.js js/om/login.js assets/om-logo.png llms.txt guide/index.html; do
  c="$(curl -s -o "$TMP/o" -m 20 -w '%{http_code}' "$URL/$u" || true)"; m="${u:-index.html}"
  if [ "$c" = 200 ] && cmp -s "$TMP/o" "$DIR/$m"; then echo "  /$u : bon"; else echo "  /$u : $c, contenu différent"; ok=0; fi
done
[ "$ok" = 1 ] || retour
echo "Aido 2.75.1 est à jour, avec la connexion OM. Sauvegarde : $SAVE"
