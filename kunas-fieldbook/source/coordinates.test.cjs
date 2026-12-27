const fs = require("node:fs"),
  assert = require("node:assert/strict");
const source = fs.readFileSync(
  require("node:path").join(__dirname, "ui", "coordinates.js"),
  "utf8",
);
const parse = require("node:vm").runInNewContext(source + ";parseCoordinates");
let fail = 0,
  n = 0;
function test(s, expected) {
  n++;
  const actual = parse(s);
  if (!(
    (!expected && !actual) ||
    (expected &&
      actual &&
      expected.every((a, i) => Math.abs(actual[i] - a) < 1e-8))
  )) {
    console.log({ s, actual, expected });
    fail++;
  }
}
for (const s of [
  `38.573, -109.55`,
  `38.573 -109.55`,
  `38.573° N 109.55° W`,
  `N38.573 W109.55`,
  `N 38°34'22.8" W 109°33'0"`,
  `38°34′22.8″N 109°33′00″W`,
  `38° 34’ 22.8” N, 109° 33’ 00” W`,
  `38 34 22.8 N 109 33 00 W`,
  `38 34 22.8 -109 33 00`,
  `38:34:22.8 -109:33:00`,
  `38°34'22.8"N109°33'00"W`,
  `38°34.38'N, 109°33'W`,
  `Lat: 38.573, Long: -109.55`,
  `W109.55 N38.573`,
  `38.573n 109.55w`,
  `38.573; −109.55`,
  `+38.573°,-109.55°`,
])
  test(s, [38.573, -109.55]);
for (const [s, p] of [
  ["0,0", [0, 0]],
  ["S 12° 30′ 0″ E 41° 30′ 0″", [-12.5, 41.5]],
  [".5 +.75", [0.5, 0.75]],
  ["-0°30'00\",0", [-0.5, 0]],
  ["90 N,180 E", [90, 180]],
  ["29 81", [29, 81]],
  ["0°0′0″N,0°0′0″E", [0, 0]],
  ["0S,0W", [0, 0]],
  ["-85.051 179.999", [-85.051, 179.999]],
])
  test(s, p);
for (const s of [
  "",
  ",",
  "1,",
  "0, ",
  "-91,0",
  "0,181",
  "38°60′0″N 81°30′0″W",
  "90°0′1″N 1°E",
  "30 20 60,-110 10 00",
  "30.5°15′N 80°W",
  "12N 34S",
  "12E 34W",
  "N12N E43",
  "-23N 42E",
  "+2S,3E",
  "NaN,3",
  "12abc,43",
  "1e3,0",
  "45 20 30",
  "12..3,5",
  "1,2,3",
  "23,,45",
  "0x2,3",
  "12345 0",
  "12,34zz",
  "5",
  "38.7 51.3 55",
  "Moab, UT",
  "12°70'N,3W",
  "0:00:60,0:00:00",
  "38°34′22.8″N, 109°90′0″W",
  "30W 40",
  "0 0 0",
  "12.4,16′",
  "1, 2, 3, 4",
  null,
])
  test(s, null);
console.log(n, "tests", fail, "failed");
assert.equal(fail, 0);
