#!/usr/bin/env bash
# Sauvegarde complète du serveur : bases de données, sites, réglages, certificats. N'arrête rien, ne modifie aucun site.
# Usage : bash scripts/sauvegarde-serveur.sh             sauvegarde maintenant
#         bash scripts/sauvegarde-serveur.sh auto        sauvegarde, puis chaque nuit à 3 h 17
#         bash scripts/sauvegarde-serveur.sh projet omdotfun [auto]   un seul projet : omdotfun ou aido (auto = aussi chaque nuit)
#         bash scripts/sauvegarde-serveur.sh copie [projet]       fait un seul fichier chiffré de la dernière sauvegarde, à garder ailleurs
#         bash scripts/sauvegarde-serveur.sh redemarrage regarde si tout repart seul après un redémarrage (ne change rien)
# Les 7 dernières sont gardées dans /var/sauvegardes, lisibles par root seulement (elles contiennent les clés du serveur).
set -euo pipefail
export PATH="$PATH:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/opt/node/bin"
umask 077
DEST="${SAUVE_DEST:-/var/sauvegardes}"; GARDE="${SAUVE_GARDE:-7}"; RACINE="${SAUVE_RACINE:-}"; MODE="${1:-}"; PROJET=""; SITE="${OM_DIR:-/opt/octopus-market-next}"; HEURE="17 3"; DIT="3 h 17"
CRON="${SAUVE_CRON:-/etc/cron.d/sauvegarde-serveur}"; TOUT="$DEST"; ICI="${SAUVE_BIN:-/usr/local/sbin/sauvegarde-serveur}"
[ "$(id -u)" = 0 ] || { echo "STOP : à lancer en root."; exit 1; }
case "$MODE" in projet) PROJET="${2:-}"; MODE="${3:-}";; copie) PROJET="${2:-}";; esac
if [ -n "$PROJET" ] || [ "${1:-}" = projet ]; then
  case "$PROJET" in omdotfun) DOMAINE='omdot\.fun'; HEURE="37 3"; DIT="3 h 37";; aido) DOMAINE='aidocircle\.com'; HEURE="57 3"; DIT="3 h 57";; *) echo "STOP : projets connus : omdotfun, aido."; exit 1;; esac
  DEST="$DEST/projets/$PROJET"; CRON="$CRON-$PROJET"
fi
mo() { du -sm "$1" | cut -f1; }

if [ "$MODE" = redemarrage ]; then
  etat() { if systemctl is-enabled "$1" >/dev/null 2>&1; then echo "  bon     $1 démarre seul"; else echo "  À VOIR  $1 ne démarre pas seul"; fi; }
  for s in docker nginx cron; do etat "$s"; done
  if systemctl list-unit-files 2>/dev/null | grep -E '^pm2-[^ ]+\.service +enabled' >/dev/null; then echo "  bon     pm2 démarre seul"; else echo "  À VOIR  pm2 ne démarre pas seul"; fi
  D="${PM2_HOME:-$HOME/.pm2}/dump.pm2"
  if command -v pm2 >/dev/null; then pm2 jlist 2>/dev/null | python3 -c '
import json,sys
t=sys.stdin.read(); a=json.loads(t[t.index("["):])
try: d={x.get("name") for x in json.load(open(sys.argv[1]))}
except Exception: d=set()
for n in sorted({x["name"] for x in a}): print(("  bon     " if n in d else "  À VOIR  ")+"pm2 : "+n+(" est dans la liste" if n in d else " manque dans la liste enregistrée"))' "$D" || echo "  À VOIR  liste pm2 illisible"; fi
  docker ps --format '{{.Names}}' 2>/dev/null | while read -r c; do
    p="$(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' "$c")"
    case "$p" in always|unless-stopped) echo "  bon     docker : $c redémarre seul";; *) echo "  À VOIR  docker : $c ne redémarre pas seul";; esac
  done
  exit 0
fi

if [ "$MODE" = copie ]; then
  D="$(find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | tail -1)"
  [ -n "$D" ] || { echo "STOP : aucune sauvegarde. Lance d'abord le script sans rien."; exit 1; }
  F="$DEST/copie-$(basename "$D").tar.enc"
  [ "$(df -Pm "$DEST" | awk 'NR==2{print $4}')" -gt $(( $(mo "$D") + 1024 )) ] || { echo "STOP : pas assez de place."; exit 1; }
  echo "Choisis un mot de passe long et garde-le bien. Sans lui, la copie est inutilisable."
  IFS= read -rsp "Mot de passe (12 caractères ou plus) : " P1; echo; IFS= read -rsp "Encore une fois : " P2; echo
  [ "$P1" = "$P2" ] || { echo "STOP : les deux ne sont pas pareils."; exit 1; }
  [ "${#P1}" -ge 12 ] || { echo "STOP : trop court."; exit 1; }
  rm -f "$DEST"/copie-*.tar.enc
  tar -cf - -C "$DEST" "$(basename "$D")" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass fd:3 -out "$F" 3<<<"$P1"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass fd:3 -in "$F" 3<<<"$P1" | tar -tf - >/dev/null || { rm -f "$F"; echo "STOP : la copie ne se relit pas."; exit 1; }
  echo "Copie chiffrée prête et relue : $F ($(mo "$F") Mo)"; exit 0
fi
[ -z "$MODE" ] || [ "$MODE" = auto ] || { echo "Je ne connais pas « $MODE »."; exit 1; }

mkdir -p "$DEST"; chmod 700 "$TOUT" "$DEST"
exec 9>"$DEST/.verrou"; flock -n 9 || { echo "Une sauvegarde tourne déjà."; exit 1; }
rm -rf "$DEST"/.encours-*
T="$DEST/.encours-$$"; NOM="$(date +%Y%m%d-%H%M%S)"; mkdir -p "$T/bases" "$T/sqlite" "$T/listes"
trap 'c=$?; rm -rf "$T"; [ "$c" = 0 ] || echo "PROBLÈME : sauvegarde NON terminée. Les anciennes sont gardées. Envoie-moi ce texte."' EXIT
renice -n 15 $$ >/dev/null 2>&1 || true; ionice -c3 -p $$ 2>/dev/null || true

# Ce qui est copié, et ce qui se refait tout seul (modules, builds, blocs Dogecoin)
DOSSIERS=(/opt /var/www /srv /home /root /etc /var/spool/cron /usr/local/bin /usr/local/sbin)
SANS=(--exclude='*/node_modules' --exclude='*/.next' --exclude='*/.next.old' --exclude='*/.npm/_cacache' --exclude='*/.cache'
      --exclude='*dogecoin*/blocks' --exclude='*dogecoin*/chainstate' --exclude='*dogecoin*/indexes' --exclude='./root/sauvegardes-aido' --exclude=".$TOUT" --exclude="$TOUT")
PG=()
if command -v docker >/dev/null && docker ps >/dev/null 2>&1; then
  for c in $(docker ps --format '{{.Names}}'); do
    if docker exec "$c" sh -c 'command -v pg_dump && command -v postgres || ls /usr/lib/postgresql/*/bin/postgres' >/dev/null 2>&1; then PG+=("$c"); fi
    while IFS='|' read -r src dst; do
      [ -n "$src" ] || continue
      case "$dst" in */postgresql*/data*|/var/lib/postgresql*) SANS+=(--exclude=".$src" --exclude="$src"); continue;; esac
      case "$src" in /proc*|/sys*|/dev*|/run*|/var/run*|/|/var/lib/docker|/var/lib/docker/containers*|/var/log*) continue;; esac
      DOSSIERS+=("$src")
    done < <(docker inspect -f '{{range .Mounts}}{{.Source}}|{{.Destination}}{{"\n"}}{{end}}' "$c")
  done
fi
while read -r r; do [ -n "$r" ] && DOSSIERS+=("$r"); done < <(grep -RhsE '^[[:space:]]*root[[:space:]]' "$RACINE/etc/nginx/sites-enabled" "$RACINE/etc/nginx/conf.d" | sed -E 's/^[[:space:]]*root[[:space:]]+"?([^";]+)"?;.*/\1/' | sort -u)
if [ -n "$PROJET" ]; then # seulement ce qui appartient au projet
  DOSSIERS=(/etc/letsencrypt); mapfile -t CONFS < <(cd "${RACINE:-/}" && grep -RlsE "server_name[^;]*$DOMAINE" etc/nginx/sites-enabled etc/nginx/conf.d | while read -r f; do readlink -f "$f"; done | sed "s|^$RACINE||" | sort -u)
  [ "${#CONFS[@]}" -gt 0 ] || { echo "STOP : réglage nginx de $PROJET introuvable."; exit 1; }
  DOSSIERS+=("${CONFS[@]}" /etc/nginx/snippets /etc/nginx/nginx.conf)
  while read -r d; do [ -z "$d" ] || DOSSIERS+=("$d"); done < <(sed -nE 's/^[[:space:]]*root[[:space:]]+"?([^";]+)"?;.*/\1/p' "${CONFS[@]/#/$RACINE}" | sort -u)
  if [ "$PROJET" = omdotfun ]; then
    [ -f "$RACINE$SITE/package.json" ] || { echo "STOP : dossier d'OM introuvable ($SITE)."; exit 1; }
    DOSSIERS+=("$SITE" /opt/drc20-indexer /root/.pm2/dump.pm2 /var/spool/cron /etc/cron.d)
    P2=(); for c in "${PG[@]}"; do case "$c" in supabase*) P2+=("$c");; esac; done; PG=("${P2[@]}")
    [ "${#PG[@]}" -gt 0 ] || { echo "STOP : base de données d'OM introuvable."; exit 1; }
    for c in $(docker ps --format '{{.Names}}' | grep -E '^(supabase|realtime)' || true); do
      while IFS='|' read -r src dst; do
        case "$src|$dst" in "|"*|/proc*|/sys*|/dev*|/run*|/var/run*|"/|"*|"/var/lib/docker|"*|/var/lib/docker/containers*|/var/log*|*"|/var/lib/postgresql"*) continue;; esac
        DOSSIERS+=("$src")
      done < <(docker inspect -f '{{range .Mounts}}{{.Source}}|{{.Destination}}{{"\n"}}{{end}}' "$c")
      d="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$c" 2>/dev/null || true)"; case "$d" in /?*) DOSSIERS+=("$d");; esac
    done
  else PG=(); fi
fi
mapfile -t DOSSIERS < <(printf '%s\n' "${DOSSIERS[@]}" | sort -u | while read -r d; do [ -e "$RACINE$d" ] && echo "${d%/}"; done | awk '{for(p in v) if(index($0"/",p"/")==1) next; v[$0]; print}')

# Place libre
BESOIN="$( (cd "${RACINE:-/}" && du -cm "${SANS[@]}" "${DOSSIERS[@]/#/"${RACINE:-}"}" 2>/dev/null || true) | tail -1 | cut -f1)"
LIBRE="$(df -Pm "$DEST" | awk 'NR==2{print $4}')"
echo "Taille à copier : environ ${BESOIN:-?} Mo de fichiers. Place libre : $LIBRE Mo."
[ "$LIBRE" -gt $(( ${BESOIN:-0} + 2048 )) ] || { echo "STOP : pas assez de place sur le disque. Rien n'a changé."; exit 1; }

# 1. Bases de données
sauve_pg() { # nom, commande qui lance les outils postgres
  local n="$1" u="" x db; shift
  for x in supabase_admin postgres; do if "$@" psql -U "$x" -d postgres -Atqc "select 1 from pg_roles where rolname=current_user and rolsuper" </dev/null 2>/dev/null | grep -qx 1; then u="$x"; break; fi; done
  if [ -z "$u" ]; then x="$("$@" sh -c 'echo "${POSTGRES_USER:-}"' </dev/null 2>/dev/null || true)"; [ -n "$x" ] && "$@" psql -U "$x" -d postgres -Atqc "select 1" </dev/null >/dev/null 2>&1 && u="$x"; fi
  [ -n "$u" ] || { echo "  base $n : pas d'accès administrateur"; return 1; }
  "$@" pg_dumpall -U "$u" --globals-only </dev/null > "$T/bases/$n.roles.sql"
  while read -r db; do
    "$@" pg_dump -U "$u" -Fc -d "$db" </dev/null > "$T/bases/$n.$db.dump"
    "$@" pg_restore -l < "$T/bases/$n.$db.dump" > "$T/listes/$n.$db.txt"
    echo "  base $n / $db : $(grep -c 'TABLE DATA' "$T/listes/$n.$db.txt" || true) tables, $(du -h "$T/bases/$n.$db.dump" | cut -f1)"
  done < <("$@" psql -U "$u" -d postgres -Atqc "select datname from pg_database where datallowconn and not datistemplate order by 1" </dev/null)
}
echo "Bases de données :"
for c in "${PG[@]}"; do sauve_pg "$c" docker exec -i "$c"; done
if [ -z "$PROJET" ] && systemctl is-active --quiet postgresql 2>/dev/null && id postgres >/dev/null 2>&1; then sauve_pg serveur runuser -u postgres --; PG+=(serveur); fi
[ "${#PG[@]}" -gt 0 ] || [ "$PROJET" = aido ] || { echo "STOP : aucune base trouvée, ce n'est pas normal."; exit 1; }

# 2. Petites bases SQLite, copiées proprement même en cours d'utilisation
[ "${#DOSSIERS[@]}" -gt 0 ]; python3 - "$T/sqlite" "$RACINE" "${DOSSIERS[@]}" <<'P'
import os, sqlite3, sys, urllib.parse as u
out, rac, *ds = sys.argv[1:]; n = 0
for d in ds:
    for r, sub, fs in os.walk(rac + d):
        sub[:] = [s for s in sub if s not in ("node_modules", ".next", ".cache", "chainstate", "blocks")]
        for f in fs:
            if not f.lower().endswith((".db", ".sqlite", ".sqlite3")): continue
            p = os.path.join(r, f)
            try:
                with open(p, "rb") as h:
                    if h.read(15) != b"SQLite format 3": continue
                a = sqlite3.connect("file:" + u.quote(p) + "?mode=ro", uri=True, timeout=20); b = sqlite3.connect(os.path.join(out, u.quote(p[len(rac):], safe="")))
                a.backup(b); ok = b.execute("pragma quick_check").fetchone()[0]; b.close(); a.close()
                if ok != "ok": raise ValueError(ok)
                n += 1
            except Exception as e: print("  ATTENTION : " + p + " non copiée à part (" + type(e).__name__ + "), elle reste dans les fichiers")
print("Bases SQLite :", n)
P

# 3. Fichiers des sites, réglages, certificats, programmes
echo "Fichiers : ${DOSSIERS[*]}"
c=0; tar -czf "$T/fichiers.tgz" --warning=no-file-changed --warning=no-file-ignored --warning=no-file-removed "${SANS[@]}" -C "${RACINE:-/}" "${DOSSIERS[@]/#/.}" || c=$?
[ "$c" -le 1 ] || exit 1   # 1 = un fichier a changé pendant la copie (journal), sans gravité
tar -tzf "$T/fichiers.tgz" > "$T/listes/fichiers.txt"
{ command -v pm2 >/dev/null && pm2 ls --no-color; docker ps -a --format '{{.Names}} {{.Image}} {{.Status}}'; dpkg --get-selections; } > "$T/listes/programmes.txt" 2>/dev/null || true
cat > "$T/LIRE-MOI.txt" <<'L'
bases/     une copie par base (pg_restore), plus les comptes (.roles.sql)
sqlite/    petites bases, le nom du fichier est son ancien chemin
fichiers.tgz  sites, réglages, certificats, clés du serveur. A ouvrir dans un dossier à part, jamais directement sur /
Vérifier : sha256sum -c SOMMES
Ne pas envoyer ce dossier à quelqu'un : il contient les clés.
L
(cd "$T" && find . -type f ! -name SOMMES -print0 | sort -z | xargs -0 sha256sum > SOMMES && sha256sum --quiet -c SOMMES)
mv "$T" "$DEST/$NOM"; sync
find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -"$GARDE" | xargs -r -d '\n' rm -rf
echo "SAUVEGARDE BONNE${PROJET:+ ($PROJET)} : $DEST/$NOM ($(mo "$DEST/$NOM") Mo, $(wc -l < "$DEST/$NOM/listes/fichiers.txt") fichiers)"
echo "Gardées : $(find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20*' | wc -l) sur $GARDE."
if [ "$MODE" = auto ]; then
  [ "$(readlink -f "$0")" = "$(readlink -f "$ICI" 2>/dev/null)" ] || install -m 700 "$0" "$ICI"
  printf '%s * * * root %s >> /var/log/sauvegarde-serveur.log 2>&1\n' "$HEURE" "$ICI${PROJET:+ projet $PROJET}" > "$CRON"; chmod 644 "$CRON"
  echo "Sauvegarde automatique : chaque nuit à $DIT."
fi
