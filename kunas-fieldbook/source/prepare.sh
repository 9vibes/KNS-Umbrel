#!/bin/sh
set -eu
cd "$(dirname "$0")"
base=c036070b21fc73bf98dc8fac1dfea164a35b3836
mkdir context
git -C context init -q
git -C context fetch -q --depth=1 https://github.com/open-wanderer/wanderer.git "$base"
git -C context checkout -q --detach "$base"
git -C context apply ../fieldbook.patch ../session.patch
git -C context apply ../cookies.patch
git -C context apply ../trail-details.patch
git -C context apply ../photo-gps.patch
git -C context apply ../waypoint-editor.patch
git -C context apply ../trail-summary.patch
git -C context apply ../saved-editor.patch
git -C context apply ../drives.patch
git -C context apply ../settings.patch
git -C context apply ../mobile-login.patch
git -C context apply ../asset-cache.patch
git -C context apply ../brave-session.patch
git -C context apply ../trailspotr.patch
git -C context apply ../routing.patch
git -C context apply ../ownership.patch
git -C context apply ../regional-build.patch
git -C context apply ../public-routing.patch
git -C context apply ../offroad.patch
cp -R backend/offroad context/db/
cp backend/migrations/*.go context/db/migrations/
cp backend/offroad.test.ts context/web/src/routes/api/v1/garage/
cp -R fieldbook-terrain context/web/
cp -R fieldbook-places context/web/
git -C context apply ../protomaps/server.patch
git -C context apply ../tile-sync/server.patch
mkdir -p context/web/src/routes/api/v1/garage/layers
cp tile-sync/+server.js tile-sync/store.mjs context/web/src/routes/api/v1/garage/layers/
cp protomaps/archive.mjs protomaps/world.pmtiles context/
cp -R leaflet ui context/web/static/
cp protomaps/protomaps.js protomaps/notices.txt context/web/static/leaflet/
cp drive.html fieldbook.svg fieldbook.png context/web/static/
cp Dockerfile boot.mjs context/
printf '.git\n' >context/.dockerignore