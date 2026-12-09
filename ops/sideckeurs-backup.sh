#!/bin/bash
set -euo pipefail
umask 077

DATA=/var/lib/sideckeurs
ACCESS=/opt/sideckeurs-ops/data_access.py
DEST="$HOME/sideckeurs-backups"
DATE=$(date +%F-%H%M%S)

mkdir -p "$DEST"
TEMP=$(mktemp "$DEST/.backup-XXXXXX")
trap 'rm -f "$TEMP"' EXIT

sudo -n -u sideckeurs-app /usr/bin/python3 -I "$ACCESS" "$DATA" read local-data.json > "$TEMP"

node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$TEMP"

mv "$TEMP" "$DEST/auto-$DATE.json"



echo "Sauvegarde réussie : $DATE"

# Sauvegarde externe chiffree
rclone copy "$DEST" sideckeurs-crypt: \
    --max-depth 1 \
    --include "auto-*.json" --include "manual-*.json" \
    --retries 3

echo "Sauvegarde externe reussie"

# Conservation 30 jours
rclone delete sideckeurs-crypt: \
  --max-depth 1 \
  --include "auto-*.json" \
  --include "manual-*.json" \
  --min-age 30d \
  --drive-use-trash=false

find "$DEST" -maxdepth 1 -type f \
  \( -name 'auto-*.json' -o -name 'manual-*.json' \) \
  -mmin +43200 -delete

echo "Nettoyage des anciennes sauvegardes reussi"

# Retention locale sous l'identite applicative, sans privileges root.
sudo -n -u sideckeurs-app /usr/bin/python3 -I "$ACCESS" "$DATA" prune
echo "Nettoyage des sauvegardes internes reussi"
