#!/bin/bash
set -euo pipefail
img=${IMAGE:-$(python3 "$(dirname "$0")/../release.py" current)}
url=http://127.0.0.1:28117
docker run --rm --user 0:0 --network none --read-only -v fieldbook-test:/data "$img" node /app/boot.mjs init
export TRAILSPOTR_SETUP_PASSWORD=$(openssl rand -hex 32)
docker run -e TRAILSPOTR_SETUP_PASSWORD -d --name fieldbook --init --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true -v fieldbook-test:/data -e ORIGIN="$url" -p 127.0.0.1:28117:3000 "$img"
trap 'docker logs fieldbook' EXIT
probe(){
 curl -fsSL --retry 40 --retry-all-errors --retry-delay 2 "$url/api/v1/health"
 curl -fsSL "$url/" -o /tmp/planner
 if grep -qE 'samplePlan|Pine scrub loop|ocala[.]svg' /tmp/planner; then
   echo 'Unexpected demo trail in planner'
   exit 1
 fi
 curl -fsS -D /tmp/worker-headers "$url/ui/valhalla.js" -o /dev/null
 grep -iFq "connect-src https:" /tmp/worker-headers
 curl -fsS -D /tmp/app-headers "$url/drive.html" -o /dev/null
 grep -iFq "connect-src 'self'" /tmp/app-headers
 grep -q "watchPosition" /tmp/planner
 grep -q "trailsPage" /tmp/planner
 grep -q "drivesPage" /tmp/planner
 grep -q "updateNavigation" /tmp/planner
 grep -q "planActions" /tmp/planner
 grep -q "authTitle" /tmp/planner
 grep -q 'id="mapSearch"' /tmp/planner
 grep -q 'id="mapDock"' /tmp/planner
 grep -q 'id="pendingUploads"' /tmp/planner
 grep -q 'id="trailPage"' /tmp/planner
 if grep -qE 'pickSaved|savedPicker|Edit saved trail|planEdit[.]open[(]' /tmp/planner; then
   echo 'Unexpected edit shortcut in Plan or Map'
   exit 1
 fi
 grep -q 'Tile URL or MapTiler style URL' /tmp/planner
 for field in driverMenu openSettings buildSpeed planningSpeed routeProvider valhallaURL testValhalla useValhalla remoteTimes statTimeSource mapTimeSource bulkImport bulkExport providerKey units locate northUp turnLeft turnRight mapCover mapTime mapPlace mapSegments mapPins wholeTrail editSaved reviseTools resumeDrive terrainDetail trailLocation statDifficulty statTime statDrivetrain; do
   grep -q "id=\"$field\"" /tmp/planner
 done
 for file in symbols.js exif-reader.js solid.woff2 fontawesome-license.txt exifreader-license.txt; do
   curl -fsS "$url/waypoints/$file" >/dev/null
 done
 grep -q 'id="deletePoint"' /tmp/planner
 grep -q 'id="driveFilters"' /tmp/planner
 grep -q 'id="trailFilters"' /tmp/planner
 for name in routing.css routing.js valhalla.js settings.css settings.js session.js transfer.js fflate.js fflate-LICENSE.txt compass.js compass.css map-trail.js map-trail.css revise.js revise.css terrain.js terrain-credits.txt journal.js journal.css night-range.jpg waypoint.js trail.js elevation.js trail.css trail-ranges.svg uploads.js coordinates.js map.css map-tools.js fieldbook.css appearance.js atlas.svg poppins-latin-500-normal.woff2 museomoderno-latin-wght-normal.woff2; do
   curl -fsS "$url/ui/$name" >/dev/null
 done
 curl -fsS "$url/leaflet/leaflet.js" -o /tmp/leaflet.js
 curl -fsS "$url/leaflet/rotate.js" >/dev/null
 curl -fsS "$url/leaflet/rotate-license.txt" >/dev/null
 grep -q "Leaflet 1.9.4" /tmp/leaflet.js
 curl -fsS "$url/fieldbook.png" >/dev/null
 docker exec fieldbook sha256sum /data/keys.json >"/tmp/$1"
}
probe before
node "$(dirname "$0")/upload-smoke.mjs"
docker restart fieldbook
probe after
docker exec fieldbook sh -c 'test -f /data/routing/*/active.json && test -f /data/routing/*/build-*/monaco.osm.pbf'
curl -fsS "$url/api/v1/auth/setup" | grep -q '"pending":false'
cmp /tmp/before /tmp/after
