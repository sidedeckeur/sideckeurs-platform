#!/bin/bash
set -euo pipefail
umask 077

PROD="$HOME/sideckeurs-platform"
DEST="$HOME/sideckeurs-recovery-backups"
AGE="$HOME/.local/opt/age-1.4.0/age"
PUBLIC="$HOME/sideckeurs-recovery-public.txt"

mkdir -p "$DEST"

exec 9>"$DEST/.lock"
flock -n 9

TEMP=$(mktemp -d "$DEST/.build-XXXXXX")
trap 'rm -rf "$TEMP"' EXIT

DATE=$(date -u +%Y%m%dT%H%M%SZ)
NAME="recovery-$DATE.tar.gz.age"

COMMIT=$(git -C "$PROD" rev-parse HEAD)
test "$COMMIT" = "$(cat /opt/sideckeurs-app/.release-commit)"
VERSION=$(node -p "require('/opt/sideckeurs-app/package.json').version")

test -s "$PUBLIC"
test -x "$AGE"

echo "===== CONSTRUCTION DE LA SAUVEGARDE ====="

sudo -n python3 - "$HOME" "$COMMIT" "$VERSION" <<'PY' |
import sys
import json
import shutil
import hashlib
import tempfile
import tarfile
import shlex
import stat
import pwd
import subprocess
from pathlib import Path
from datetime import datetime, timezone

home = Path(sys.argv[1])
commit = sys.argv[2]
version = sys.argv[3]
prod = home / "sideckeurs-platform"

with tempfile.TemporaryDirectory(
    prefix="sideckeurs-recovery-"
) as tmp:

    stage = Path(tmp)
    metadata = {}
    included = set()

    def capture(source, required=True):
        source = Path(source)

        if not source.exists():
            if required:
                raise FileNotFoundError(str(source))
            return

        if source.is_symlink():
            raise ValueError("Lien symbolique a verifier: " + str(source))

        if source.is_dir():
            for child in sorted(source.iterdir()):
                capture(child)
            return

        if not source.is_file():
            raise ValueError("Type de fichier inattendu")

        if source in included:
            return

        included.add(source)

        relative = Path("rootfs") / source.relative_to("/")
        target = stage / relative

        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)

        info = source.stat()

        metadata[str(relative)] = {
            "mode": oct(stat.S_IMODE(info.st_mode)),
            "uid": info.st_uid,
            "gid": info.st_gid
        }

    # Application-controlled data must never be read as root.
    app = pwd.getpwnam("sideckeurs-app")
    data_dir = Path("/var/lib/sideckeurs")
    helper = "/opt/sideckeurs-ops/data_access.py"
    def app_access(*args):
        return subprocess.run(
            ["/usr/bin/python3", "-I", helper, str(data_dir), *args],
            user=app.pw_uid, group=app.pw_gid, extra_groups=[],
            env={"PATH":"/usr/bin:/bin", "LANG":"C"},
            stdout=subprocess.PIPE, check=True, timeout=120
        ).stdout

    import re
    names = json.loads(app_access("inventory"))
    assert isinstance(names, list) and len(names) == len(set(names))
    assert {"local-data.json", "card-catalog.json"} <= set(names)
    for name in names:
        if name not in {"local-data.json", "local-data.json.previous", "card-catalog.json"} and not re.fullmatch(r"(?:local-backups/backup-\d{13}\.json|ledger/deleted-[a-f0-9]{64})", name):
            raise ValueError("Unexpected application data name")
        raw = app_access("read", name)
        if name.startswith("ledger/"):
            assert raw == b"sideckeurs-deletion-v1\n"
        else:
            json.loads(raw)
        source = data_dir / name
        relative = Path("rootfs") / source.relative_to("/")
        target = stage / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        target.chmod(0o600)
        metadata[str(relative)] = {"mode":"0o600", "uid":app.pw_uid, "gid":app.pw_gid}
        included.add(source)
    for filename in ("data_access.py", "ledger_broker.py"):
        capture(Path("/opt/sideckeurs-ops") / filename)
    capture(Path("/opt/sideckeurs-app/.release-commit"))
    for filename in ("sideckeurs-ledger.socket", "sideckeurs-ledger.service"):
        capture(Path("/etc/systemd/system") / filename)

    capture(Path("/etc/caddy/Caddyfile"))

    units = [
        Path("/etc/systemd/system/sideckeurs.service"),
        Path("/etc/systemd/system/sideckeurs-backup.service"),
        Path("/etc/systemd/system/sideckeurs-backup.timer")
    ]

    units += sorted(Path(
        "/etc/systemd/system/sideckeurs.service.d"
    ).glob("*.conf"))

    for unit in units:
        capture(unit)

        for line in unit.read_text().splitlines():
            line = line.strip()

            if not line.startswith("EnvironmentFile="):
                continue

            for item in shlex.split(line.split("=", 1)[1]):
                optional = item.startswith("-")
                path = item.removeprefix("-")
                target = Path(path)

                if (
                    not target.is_absolute()
                    or ".." in target.parts
                    or any(c in path for c in "*?[]%$")
                ):
                    raise ValueError(
                        "Chemin EnvironmentFile a verifier"
                    )

                capture(target, not optional)

    capture(home / "sideckeurs-backup.sh")
    capture(home / "sideckeurs-recovery-build.sh")
    capture(home / "sideckeurs-recovery-run.sh")
    capture(home / "sideckeurs-recovery-retention.py")
    capture(Path("/etc/systemd/system/sideckeurs-recovery.service"), False)
    capture(Path("/etc/systemd/system/sideckeurs-recovery.timer"), False)


    # Sideckeurs Health Monitor
    monitor_dir = home / "sideckeurs-monitor"

    for filename in (
        "check.py",
        "advanced.py",
        "monitor.py",
        "notify.py",
        "delivery.py",
        "origin.txt",
        "mail-config.json",
        "state.json"
    ):
        capture(monitor_dir / filename)

    capture(Path("/etc/systemd/system/sideckeurs-monitor.service"))
    capture(Path("/etc/systemd/system/sideckeurs-monitor.timer"))


    # V7.2.6 deletion ledger
    capture(monitor_dir / "deletion_check.py")

    capture(home / "sideckeurs-restore-safe.sh")
    capture(home / "sideckeurs-recovery-public.txt")

    # Validation des copies JSON
    for filename in ["local-data.json", "card-catalog.json"]:
        path = stage / "rootfs" / data_dir.relative_to("/") / filename
        json.loads(path.read_text())

    manifest = {
        "version": version,
        "commit": commit,
        "created": datetime.now(timezone.utc).isoformat(),
        "files": metadata
    }

    (stage / "recovery-metadata.json").write_text(
        json.dumps(manifest, indent=2) + "\n"
    )

    # Empreintes des fichiers effectivement archives
    files = sorted(
        p for p in stage.rglob("*") if p.is_file()
    )

    with (stage / "SHA256SUMS").open("w") as output:
        for p in files:
            digest = hashlib.file_digest(
                p.open("rb"), "sha256"
            ).hexdigest()

            output.write(
                f"{digest}  {p.relative_to(stage)}\n"
            )

    print(
        f"Fichiers sources sauvegardes: {len(included)}",
        file=sys.stderr
    )

    print("Validation JSON reussie", file=sys.stderr)
    print("Manifest SHA-256 cree", file=sys.stderr)

    # Flux compresse directement vers Age
    with tarfile.open(
        fileobj=sys.stdout.buffer,
        mode="w|gz"
    ) as archive:
        for item in sorted(stage.iterdir()):
            archive.add(item, arcname=item.name)

PY
"$AGE" -R "$PUBLIC" > "$TEMP/$NAME"

echo "===== VERIFICATION ARCHIVE CHIFFREE ====="

cd "$TEMP"

test -s "$NAME"

sha256sum "$NAME" > "$NAME.sha256"
sha256sum -c "$NAME.sha256"

test ! -e "$DEST/$NAME"

mv "$NAME" "$NAME.sha256" "$DEST/"

echo "===== SAUVEGARDE COMPLETE CREEE ====="

ls -lh "$DEST/$NAME" "$DEST/$NAME.sha256"

echo "===== VERSION SAUVEGARDEE ====="
echo "$VERSION"
echo "$COMMIT"

echo "===== PRODUCTION ====="
systemctl is-active sideckeurs

printf "RECOVERY_ARCHIVE=%s\\n" "$NAME"
