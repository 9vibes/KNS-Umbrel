import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { threadBudget } from "./context/web/src/lib/server/routing.js";

const GiB = 1024 ** 3;
assert.deepEqual(
  ["light", "auto", "fast"].map((speed) =>
    threadBudget(24, 48 * GiB, GiB, speed),
  ),
  [2, 12, 16],
);
assert.equal(threadBudget(4, 16 * GiB, 0, "fast"), 3);
assert.equal(threadBudget(1, 32 * GiB, 0, "auto"), 1);
assert.equal(threadBudget(16, 3 * GiB, GiB, "fast"), 1);

// Straight synthetic routes in metres. Exercise the real client matcher,
// including failed matches partway through an untimed trail.
const nodes = new Map();
const $ = (id) => {
  if (!nodes.has(id))
    nodes.set(id, {
      replaceChildren() {},
      setAttribute() {},
      classList: { toggle() {} },
    });
  return nodes.get(id);
};
const latLng = ([lat, lng]) => ({
  lat,
  lng,
  distanceTo(p) {
    return Math.abs(lat - (p.lat ?? p[0])) * 100000;
  },
});
const profile = (ordered) => {
  const legs = [];
  let total = 0;
  for (const segment of ordered) {
    for (let i = 1; i < segment.length; i++) {
      const a = latLng(segment[i - 1]),
        b = latLng(segment[i]),
        length = a.distanceTo(b);
      legs.push({ a, b, length, start: total });
      total += length;
    }
  }
  return { ordered, total, legs };
};
let calls = 0,
  failAt = 0;
const request = async (url, method, { points }) => {
  assert.equal(url, "routing");
  assert.equal(method, "POST");
  if (++calls === failAt) throw Error("no match");
  return { seconds: 600, steps: [], line: [points[0], points.at(-1)] };
};
const context = {
  $,
  profile,
  request,
  L: { latLng },
  deltaLon: (x) => x,
  Option: class {},
  state: { actor: "demo" },
  shared: false,
  navigator: { onLine: true },
  preference: () => null,
  trailView: { elapsed: (seconds) => String(seconds) },
  selected: null,
  navWatch: null,
  surface: "trailPage",
  clearTimeout,
  document: { querySelectorAll: () => [] },
};
const js = readFileSync(new URL("./ui/routing.js", import.meta.url), "utf8");
const routing = runInNewContext(js + "\nsetupRouting()", context);
$("units").value = "mi";
routing.account();
const settle = () => new Promise((resolve) => setImmediate(resolve));
const line = () =>
  profile([
    [
      [0, 0],
      [1.3, 0],
    ],
  ]);
routing.showTime("statTime", 0, line());
assert.equal($("statTimeLabel").textContent, "Est. time");
assert.equal($("statTimeSource").textContent, "10 mph avg");
assert.equal(calls, 0);
$("useRouting").checked = true;
$("useRouting").onchange();
await settle();
assert.equal(calls, 6);
assert.equal($("statTime").textContent, "3600");
assert.equal($("statTimeSource").textContent, "Valhalla");
failAt = calls + 2;
routing.showTime("mapTime", 0, line());
await settle();
assert.equal($("mapTimeSource").textContent, "10 mph avg");
assert.equal(
  $("mapTime").textContent,
  String(Math.round((130000 / 16093.44) * 60) * 60),
);
routing.showTime("mapTime", 0, line());
routing.showTime("mapTime", 5220, line());
await settle();
assert.equal($("mapTime").textContent, "5220");
assert.equal($("mapTimeLabel").textContent, "Total time");
assert($("mapTimeSource").hidden);
console.log(
  "Build limits, long trail estimates, fallback and recorded time checks passed",
);
