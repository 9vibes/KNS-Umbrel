import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

const decompress = promisify(gunzip);
let atlas;
const recent = new Map();

// The cache contains public geography only. No trail or driver data is cached.
async function openAtlas() {
  const bytes = await readFile("fieldbook-places/places.bin");
  const start = 4 + bytes.readUInt32LE();
  const meta = JSON.parse(bytes.toString("utf8", 4, start));
  return { ...meta, data: bytes.subarray(start) };
}
async function tile(book, key) {
  if (recent.has(key)) {
    const hit = recent.get(key);
    recent.delete(key);
    recent.set(key, hit);
    return hit;
  }
  const [offset, length] = book.index[key];
  const task = decompress(book.data.subarray(offset, offset + length)).then(
    (raw) => JSON.parse(raw.toString("utf8")),
  );
  recent.set(key, task);
  if (recent.size > 6) recent.delete(recent.keys().next().value);
  return task;
}

// Even-odd crossing handles holes as well as outer rings. Coordinates are
// stored as deltas, including the closing vertex of every ring.
function contains(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    let ax = ring[0],
      ay = ring[1];
    for (let i = 2; i < ring.length; i += 2) {
      const bx = ax + ring[i],
        by = ay + ring[i + 1];
      if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay))
        inside = !inside;
      ax = bx;
      ay = by;
    }
  }
  return inside;
}

function describe([areas, towns], scale, lat, lon) {
  const x = lon * scale,
    y = lat * scale;
  for (const [name, [west, south, east, north], rings] of areas) {
    if (
      x >= west &&
      x <= east &&
      y >= south &&
      y <= north &&
      contains(rings, x, y)
    )
      return name;
  }
  // GeoNames provides town centers, not municipal boundaries.
  let closest = "",
    best = Math.sin(35 / (2 * 6371)) ** 2;
  const rad = Math.PI / 180,
    cosLat = Math.cos(lat * rad);
  for (const [a, b, label] of towns) {
    const dy = b / scale - lat;
    if (Math.abs(dy) > 0.32) continue;
    const h =
      Math.sin((dy * rad) / 2) ** 2 +
      cosLat *
        Math.cos((b / scale) * rad) *
        Math.sin(((a / scale - lon) * rad) / 2) ** 2;
    if (h < best) {
      best = h;
      closest = label;
    }
  }
  return closest ? "Near " + closest : "";
}

export async function trailLocations(routes) {
  const missing = routes.filter(
    (r) =>
      !r.location?.trim() &&
      r.gpx &&
      Number.isFinite(r.lat) &&
      Number.isFinite(r.lon) &&
      Math.abs(r.lat) <= 90 &&
      Math.abs(r.lon) <= 180 &&
      (r.lat !== 0 || r.lon !== 0),
  );
  if (!missing.length) return;
  try {
    atlas ??= openAtlas();
    const book = await atlas;
    const groups = new Map();
    for (const r of missing) {
      const key =
        Math.floor(r.lon / book.width) + "," + Math.floor(r.lat / book.width);
      if (!book.index[key]) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    for (const [key, records] of groups) {
      const part = await tile(book, key);
      for (const r of records)
        r.location = describe(part, book.scale, r.lat, r.lon);
    }
  } catch {
    // A missing place index must never block access to the owner's trails.
    atlas = undefined;
    recent.clear();
    console.warn("Fieldbook place data unavailable");
  }
}
