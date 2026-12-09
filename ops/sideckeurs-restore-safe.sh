#!/bin/bash
set -euo pipefail
umask 077
if [ "$#" -ne 2 ] || [ "$2" != "--reviewed" ]; then
    echo "Usage: $0 NOM_SAUVEGARDE --reviewed"; exit 1
fi
cd "$HOME/sideckeurs-platform"
test "$(systemctl show sideckeurs -p ActiveState --value)" = inactive
git merge-base --is-ancestor 71adea5a6696296e70748898d585dfa69ea29ddb HEAD
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD)" = "$(cat /opt/sideckeurs-app/.release-commit)"
test "$(node -p "require('/opt/sideckeurs-app/package.json').version")" = 7.2.7
systemctl is-active --quiet sideckeurs-ledger.socket
cd /opt/sideckeurs-app
exec sudo -n -u sideckeurs-app env -i HOME=/var/lib/sideckeurs PATH=/usr/bin:/bin \
    STM_MODE=staging STM_DATA_DIR=/var/lib/sideckeurs \
    STM_DELETION_LEDGER_DIR=/var/lib/sideckeurs/ledger \
    STM_DELETION_LEDGER_SOCKET=/run/sideckeurs-ledger/ledger.sock \
    /usr/bin/node restore-backup.mjs "$1" --yes
