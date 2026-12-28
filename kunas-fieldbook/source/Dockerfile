# Use the pinned project's native tools in one-shot mode. No public
# routing listener, Python interpreter or global map download at runtime.
FROM python:3.12-slim-bookworm AS routing
WORKDIR /bundle
RUN echo 'pyvalhalla==3.9.3 --hash=sha256:3b9aea5b8035ca5a5cb3073f8ca36a85402ec6cc6b629e47f3f1e7bc5a4d7873' >/tmp/tools.txt && \
    pip install --only-binary=:all: --require-hashes --no-cache-dir --target=/wheel -r /tmp/tools.txt && \
    python /wheel/valhalla/valhalla_build_config.py >default.json && \
    mkdir -p valhalla/bin && \
    cp /wheel/valhalla/bin/valhalla_service /wheel/valhalla/bin/valhalla_build_tiles valhalla/bin/ && \
    cp -R /wheel/pyvalhalla.libs /wheel/pyvalhalla-*.dist-info ./ && \
    chmod 755 valhalla/bin/*

FROM python:3.12-slim AS terrain
WORKDIR /terrain
ADD --checksum=sha256:dcad80619f91773d0ba9c159f6d7b504664a42f0222c059689ea8efc207dd25d https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO1/data/ice_surface/cell_registered/binary/etopo1_ice_c_i2.zip /terrain/height.zip
COPY web/fieldbook-terrain/pack.py ./
RUN python pack.py height.zip relief.bin

FROM golang:1.26 AS db
WORKDIR /src
COPY db/go.* ./
RUN go mod download
COPY db/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /fieldbook-db .
FROM node:24-bookworm AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build
FROM node:24-bookworm-slim AS runtime
LABEL org.opencontainers.image.source="https://github.com/9vibes/KNS-Umbrel"
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit && npm cache clean --force
COPY web/server.js archive.mjs world.pmtiles ./
COPY web/fieldbook-places/places.bin ./fieldbook-places/places.bin
COPY --from=terrain /terrain/relief.bin ./fieldbook-terrain/relief.bin
COPY web/src/lib/server/upload_body_limit.js ./src/lib/server/
COPY --from=web /web/build ./build
COPY --from=db /fieldbook-db /app/db/fieldbook-db
COPY db/templates /app/db/templates
ADD --checksum=sha256:266c3ee7f4b24f73e27a4b089e0b3c2908292066e957584ed6601ec4d929441d --chmod=755 https://github.com/meilisearch/meilisearch/releases/download/v1.36.0/meilisearch-linux-amd64 /app/meilisearch
COPY --from=routing /bundle /app/routing
RUN /app/routing/valhalla/bin/valhalla_build_tiles --version && /app/routing/valhalla/bin/valhalla_service --version
COPY boot.mjs LICENSE /app/
USER 1000:1000
HEALTHCHECK --interval=20s --timeout=5s --start-period=90s CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","/app/boot.mjs"]
