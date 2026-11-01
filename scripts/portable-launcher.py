"""Portable Windows entry point. No system Node/Python needed in the built package."""
import json
import os
from pathlib import Path
import runpy
import secrets
import socket
import subprocess
import sys

if '--image-worker' in sys.argv:
    runpy.run_path(str(Path(sys._MEIPASS) / 'u2net-worker.py'), run_name='__main__')
    raise SystemExit(0)

root = Path(sys.executable).parent
background = '--background' in sys.argv
os.chdir(root)
try:
    probe = socket.socket()
    try:
        probe.bind(('127.0.0.1', 17839))
    except OSError:
        if background:
            raise SystemExit(0)
        raise RuntimeError('Port 17839 is already in use. Close the other Sticker bridge first.')
    finally:
        probe.close()
    private = root / 'bridge' / 'private'
    private.mkdir(exist_ok=True)
    key_path = private / 'pairing-key'
    if not key_path.exists():
        key_path.write_text(secrets.token_hex(32), encoding='ascii')
    key = key_path.read_text(encoding='ascii').strip()
    if len(key) != 64 or any(c not in '0123456789abcdef' for c in key):
        raise RuntimeError('Invalid pairing key; do not delete existing session data blindly.')
    (root / 'extension' / 'bridge-config.js').write_text('const STICKER_BRIDGE_KEY = ' + json.dumps(key) + ';\n', encoding='utf-8')
    env = os.environ.copy()
    env['STICKER_IMAGE_WORKER'] = str(Path(sys.executable))
    env['STICKER_MODEL'] = str(root / 'bridge' / 'models' / 'u2netp.onnx')
    print('Sticker Nha Lam - portable Windows x64', flush=True)
    print('Load this folder in Edge/Chrome extensions:', root / 'extension', flush=True)
    print('Keep this window open. Press Ctrl+C to stop.', flush=True)
    log = open(private / 'bridge.log', 'a', encoding='utf-8') if background else None
    process = subprocess.Popen([str(root / 'runtime' / 'node.exe'), str(root / 'bridge' / 'server.mjs')], env=env,
                               creationflags=subprocess.CREATE_NO_WINDOW if background else 0,
                               stdout=log, stderr=log)
    try:
        result = process.wait()
    except KeyboardInterrupt:
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.terminate()
        result = 0
    if result:
        raise RuntimeError('Bridge stopped unexpectedly. Code: ' + str(result))
except Exception as error:
    print('ERROR:', error, flush=True)
    if background:
        try:
            (root / 'bridge' / 'private' / 'startup-error.txt').write_text(str(error), encoding='utf-8')
        except OSError:
            pass
    else:
        input('Press Enter to close...')
    raise SystemExit(1)
