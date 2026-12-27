const assert = require("node:assert/strict");
const source = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "ui", "elevation.js"),
  "utf8",
);
const { elevationSections, pointAlong, elevationPaths } =
  require("node:vm").runInNewContext(
    source + ";({elevationSections,pointAlong,elevationPaths})",
  );
const course = { legs: [], ordered: [[], []], total: 0 };
function segment(index, start, heights) {
  const points = heights.map((alt, i) => ({
    lat: start + i / 10,
    lng: start + i / 10,
    alt,
  }));
  for (let i = 1; i < points.length; i++) {
    course.legs.push({
      start: course.total,
      length: 100,
      index,
      a: points[i - 1],
      b: points[i],
    });
    course.total += 100;
  }
}
segment(0, 1, [0, 40, 10]);
segment(1, 20, [1010, 1030, undefined, 900, 880]);
const [all, first, second] = elevationSections(course);
assert.equal(all.up, 60);
assert.equal(all.down, 50);
assert.equal(all.low, 0);
assert.equal(all.high, 1030);
assert.equal(all.end, 600);
assert.equal(second.start, 200);
assert.equal(first.end, 200);
assert.equal(pointAlong(first, 0.25).h, 20);
assert.equal(pointAlong(first, 1).h, 10);
assert.equal(pointAlong(second, 0).h, 1010);
assert.equal(pointAlong(all, 1 / 3).lat, 20);
assert.equal(pointAlong(all, 1).distance, 600);
assert.equal(pointAlong(all, 0.6).h, null);
assert.equal(elevationPaths(all).line.split("M").length - 1, 3);
assert.equal(elevationPaths(all).breaks.split("M").length - 1, 1);
assert(!elevationPaths(all).line.includes("NaN"));
for (const leg of course.legs) {
  delete leg.a.alt;
  delete leg.b.alt;
}
const [flat] = elevationSections(course);
assert.equal(flat.pairs, 0);
assert.equal(elevationPaths(flat).line, "");
assert.equal(pointAlong(flat, 0.5).distance, 300);
console.log(
  "Elevation across segments, gaps, missing heights, sea level and map cursor passed",
);
