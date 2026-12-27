#!/bin/sh
set -eu
app=$(dirname "$(realpath "$0")")
maps=${GRAPH_ROOT:-/maps}
if [ "$(id -u)" = 0 ]; then
    chown 1000:1000 "$maps"
    exec setpriv --reuid=1000 --regid=1000 --clear-groups /bin/sh "$app/start.sh"
fi
mkdir -p "$maps"
venv="$maps/runtime-3.9.3"
if [ ! -f "$venv/ready" ]; then
    python -m venv "$venv"
    "$venv/bin/python" -m pip install --disable-pip-version-check --no-cache-dir --require-hashes --only-binary=:all: -r "$app/requirements.txt"
    "$venv/bin/python" -c 'import valhalla'
    touch "$venv/ready"
fi
export PATH="$venv/bin:$PATH"
exec python -u "$app/server.py"
