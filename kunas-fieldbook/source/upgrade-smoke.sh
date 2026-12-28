#!/bin/bash
# Only for disposable CI runners. Never mount an installed app volume.
set -euo pipefail
: "${IMAGE:?missing candidate image}"
cd "$(dirname "$0")"
old=ghcr.io/9vibes/kunas-fieldbook:0.15.2@sha256:f6c13f0819d8319e27c12ed7ae66faa0138b8447114c7255660ce50723798151
vol=$(docker volume create)
backup=$(docker volume create)
name="upgrade-${vol:0:12}"
work=$(mktemp -d)
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm "$vol" "$backup" >/dev/null
  rm -f "$work/fixture.json"
  rmdir "$work"
}
trap cleanup EXIT
export TRAILSPOTR_SETUP_PASSWORD=$(openssl rand -hex 32)
export FIXTURE="$work/fixture.json"
start() {
  docker run --rm --user 0:0 --network none --read-only -v "$2:/data" "$1" node /app/boot.mjs init
  docker run -d --name "$name" -e TRAILSPOTR_SETUP_PASSWORD -e ORIGIN=http://127.0.0.1:28118 --init --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true -v "$2:/data" -p 127.0.0.1:28118:3000 "$1"
  curl -fsS --retry 40 --retry-all-errors --retry-delay 2 http://127.0.0.1:28118/api/v1/health >/dev/null
}
stop() { docker stop -t 30 "$name" && docker rm "$name"; }
start "$old" "$vol"
node upgrade-smoke.mjs seed
stop
docker run --rm --network none --user 0:0 --entrypoint /bin/sh -v "$vol:/from:ro" -v "$backup:/to" "$old" -ec 'cp -a /from/. /to/'
start "$IMAGE" "$vol"
node upgrade-smoke.mjs upgrade
stop
start "$IMAGE" "$vol"
node upgrade-smoke.mjs restart
stop
start "$old" "$backup"
node upgrade-smoke.mjs rollback
