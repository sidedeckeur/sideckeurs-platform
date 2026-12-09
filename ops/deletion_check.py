"""Read-only ledger health check. Never return marker names."""
import re
import subprocess
import time
from pathlib import Path

MARKER = re.compile(r"deleted-[a-f0-9]{64}")
SENTINEL = b"sideckeurs-deletion-v1\n"
REMOTE = "sideckeurs-crypt:deletion-ledger-v1"
FLAGS = ["--contimeout", "5s", "--timeout", "10s", "--retries", "1", "--low-level-retries", "1"]

def call(*args):
    return subprocess.run(["rclone", *args, *FLAGS], stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, timeout=20, check=True).stdout

def deletion_ledger():
    try:
        import json
        local = json.loads(subprocess.run(
            ["sudo", "-n", "-u", "sideckeurs-app", "/usr/bin/python3", "-I",
             "/opt/sideckeurs-ops/data_access.py", "/var/lib/sideckeurs", "ledger"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=20, check=True
        ).stdout)
        if not isinstance(local, dict) or any(not MARKER.fullmatch(n) or not isinstance(t, (float,int)) for n,t in local.items()):
            return False, {"reason":"invalid_local_listing"}
        if call("cat", REMOTE + "/ledger-v1") != SENTINEL:
            return False, {"reason": "invalid_remote_sentinel"}
        entries = call("lsf", REMOTE, "--files-only", "--max-depth", "1").decode().splitlines()
        if len(entries) != len(set(entries)) or "ledger-v1" not in entries or any(
            n != "ledger-v1" and not MARKER.fullmatch(n) for n in entries
        ):
            return False, {"reason": "invalid_remote_listing"}
        remote = set(entries) - {"ledger-v1"}
        pending = set(local) - remote
        old = sum(time.time() - local[n] >= 120 for n in pending)
        # Remote-only markers can indicate a stale/incomplete local registry.
        missing_local = len(remote - set(local))
        return old == 0 and missing_local == 0, {
            "local_count": len(local), "remote_count": len(remote),
            "pending": len(pending), "pending_over_120s": old,
            "missing_local": missing_local,
        }
    except Exception as e:
        return False, {"reason": type(e).__name__}
