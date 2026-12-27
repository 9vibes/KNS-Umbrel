import assert from "node:assert/strict";
import { trailLocations } from "./lookup.mjs";
const rows = [
  [40.105, -74.35],
  [29.187, -82.14],
  [38.572, -109.55],
  [38.58, -109.63],
  [48.857, 2.352],
  [0, 0],
  [0, -130],
  [40.105, -74.35, "Saved trailhead"],
  [90, 180],
  [40.105, -74.35, "", ""],
].map(([lat, lon, location = "", gpx = "track.gpx"]) => ({
  lat,
  lon,
  location,
  gpx,
}));
await trailLocations(rows);
console.log(rows.map((r) => r.location));
assert.equal(rows[0].location, "Jackson Township, New Jersey, United States");
assert.equal(rows[1].location, "Ocala, Florida, United States");
assert.equal(rows[2].location, "Moab, Utah, United States");
assert.match(rows[3].location, /County, Utah, United States$/);
assert.match(rows[4].location, /^Near .*France$/);
assert.deepEqual(
  rows.slice(5).map((r) => r.location),
  ["", "", "Saved trailhead", "", ""],
);
console.log("Trailhead locations, saved overrides and remote fallbacks passed");
