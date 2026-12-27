# Valhalla for Wanderer

A single-user routing service for Umbrel. This package wraps [Valhalla](https://github.com/valhalla/valhalla) with JSON `POST /route` and `POST /height` for Wanderer, not the complete Valhalla HTTP API. It does not host basemaps or address search.

## Setup

1. Install Valhalla from the KUNAS store. The default **Monaco** extract is a small test, not worldwide coverage. First boot needs internet access for the hash-pinned PyPI wheel, map and terrain downloads.
2. In Umbrel’s app settings, set `REGIONS` on Valhalla’s `server` service and restart. Use 1–12 comma-separated `properties.id` values from the [Geofabrik index](https://download.geofabrik.de/index-v1.json), e.g. `us/new-york,us/new-jersey,us/connecticut`. Select adjacent extracts for cross-border trips. Avoid overlapping parent and child regions.
3. Open Valhalla via Umbrel (port 28002). Wait for **Online** and verify **Active maps** matches your selection. The old region may remain online during a build.
4. In Wanderer’s `web` service, set `VALHALLA_URL` to `http://kunas-valhalla_server_1:8002` and restart Wanderer. Use the internal hostname, not localhost, the authenticated dashboard or a URL ending in `/route`. Both services must share Umbrel’s network. Try a short route inside your map. To undo, restore the previous variable and restart Wanderer.

## Operation

- `UPDATE_DAYS` defaults to `7`. Use `0` to disable scheduled rebuilds. Changed region or elevation settings trigger a rebuild on startup. Failed builds retry hourly; check `/status` for `error` and app logs for details. A successful build swaps graphs and briefly restarts the API.
- `ELEVATION=true` caches one-degree [Mapzen Skadi](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) cells for the regional bounding boxes. Maximum 256 cells per selection. Some ocean or missing cells return no heights. Setting `false` saves space but leaves Wanderer without local elevation values.
- Use small extracts first. Allow room for two routing graphs, downloads, build files and cached terrain under `data/maps`. Builds use two worker threads and can require many GB of RAM. Disk checks are estimates, not guarantees. Removing a region does not automatically purge cached elevation. Cached maps and engine can serve requests without internet.
- Routing requests stay on the server. Map providers see the selected downloads. The internal API is unauthenticated; keep port 8002 private. Only the status UI and API through the Umbrel proxy should be accessible from outside the app network.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, via [Geofabrik](https://download.geofabrik.de/). Retain the required attribution when publishing maps or data.

## Smoke test

From this directory on Linux with Python 3.14 and `venv`, as a non-root user:

```sh
GRAPH_ROOT="$(mktemp -d)" BIND=127.0.0.1 sh data/app/start.sh
```

In another terminal, after the server starts, run `python3 test.py`. It checks real Monaco pedestrian, bicycle and car routes, decoded elevation samples and error responses. For a container test, use a disposable volume:

```sh
docker run --rm --init -p 127.0.0.1:8002:8002 -v "$PWD/data/app:/app:ro" -v /maps -w /maps \
  python:3.14-trixie@sha256:1a2244eb9c1f40330594e20bc12c862ec8c3aba4ad6f8d027305f24e5330f561 /bin/sh /app/start.sh
```
