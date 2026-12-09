#!/usr/bin/env python3
"""Restricted deletion ledger broker. Systemd supplies the Unix listening socket."""
import argparse
import json
import os
import re
import socket
import subprocess
import tempfile
import time
from pathlib import Path

MARKER = re.compile(r'deleted-[a-f0-9]{64}\Z')
CONTENTS = b'sideckeurs-deletion-v1\n'
SENTINEL = 'ledger-v1'
LIMIT = 8 * 1024 * 1024
FLAGS = ['--contimeout','5s','--timeout','10s','--retries','1','--low-level-retries','1']

class Broker:
    def __init__(self, remote, config, rclone='/usr/bin/rclone'):
        if not re.fullmatch(r'sideckeurs-crypt:[A-Za-z0-9_-]+', remote):
            raise ValueError('invalid configured remote')
        self.remote, self.config, self.rclone = remote, config, rclone

    def call(self, *args):
        result = subprocess.run([self.rclone, '--config', self.config, *args, *FLAGS],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=18, check=True)
        if len(result.stdout) > LIMIT:
            raise ValueError('response too large')
        return result.stdout

    def sentinel(self):
        if self.call('cat', self.remote + '/' + SENTINEL) != CONTENTS:
            raise ValueError('invalid sentinel')

    def handle(self, req):
        if not isinstance(req, dict):
            raise ValueError('invalid request')
        if req == {'op':'list'}:
            self.sentinel()
            names = self.call('lsf', self.remote, '--files-only', '--max-depth','1').decode('ascii').splitlines()
            if len(set(names)) != len(names) or SENTINEL not in names or any(n != SENTINEL and not MARKER.fullmatch(n) for n in names):
                raise ValueError('invalid listing')
            return {'ok':True, 'names':names}
        if set(req) == {'op','name'} and req['op'] == 'put' and isinstance(req['name'],str) and MARKER.fullmatch(req['name']):
            self.sentinel()
            target = self.remote + '/' + req['name']
            with tempfile.TemporaryDirectory(prefix='ledger-') as folder:
                p = Path(folder) / 'marker'
                p.write_bytes(CONTENTS)
                self.call('copyto', str(p), target, '--immutable')
            if self.call('cat', target) != CONTENTS:
                raise ValueError('marker verification failed')
            return {'ok':True}
        raise ValueError('operation denied')

def serve(listener, broker):
    while True:
        conn, _ = listener.accept()
        with conn:
            conn.settimeout(3)
            try:
                line = b''
                deadline = time.monotonic() + 3
                while not line.endswith(b'\n') and len(line) <= 256:
                    left = deadline - time.monotonic()
                    if left <= 0:
                        raise TimeoutError('request timeout')
                    conn.settimeout(left)
                    part = conn.recv(1)
                    if not part:
                        break
                    line += part
                conn.settimeout(3)
                if len(line) > 256 or not line.endswith(b'\n'):
                    raise ValueError('invalid request size')
                reply = broker.handle(json.loads(line))
            except Exception:
                reply = {'ok':False, 'error':'ledger operation failed or denied'}
            try:
                encoded = json.dumps(reply, separators=(',',':')).encode() + b'\n'
                if len(encoded) > LIMIT:
                    encoded = b'{"ok":false,"error":"response too large"}\n'
                conn.sendall(encoded)
            except OSError:
                pass

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--remote', required=True)
    p.add_argument('--config', required=True)
    p.add_argument('--rclone', default='/usr/bin/rclone')
    a = p.parse_args()
    if int(os.environ.get('LISTEN_PID','0')) != os.getpid() or os.environ.get('LISTEN_FDS') != '1':
        raise SystemExit('systemd socket activation required')
    listener = socket.socket(fileno=3)
    if listener.family != socket.AF_UNIX or not listener.getsockopt(socket.SOL_SOCKET,socket.SO_ACCEPTCONN):
        raise SystemExit('invalid listener')
    serve(listener, Broker(a.remote,a.config,a.rclone))
