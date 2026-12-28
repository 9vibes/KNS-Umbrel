// Simulated coordinates only. Exercise the production compass controller
// with an isolated map and geolocation provider, including watch ID zero.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "ui", "compass.js"),
  "utf8",
);
let bearing = 0,
  located,
  feed,
  next = 0;
const active = new Set(),
  nodes = {};
const element = (id) =>
  (nodes[id] ??= {
    style: {},
    classList: {
      toggle() {},
      contains() {
        return false;
      },
    },
    textContent: "",
    setAttribute() {},
    addEventListener() {},
    getBoundingClientRect() {
      return { left: 0, right: 320, width: 320, top: 500, bottom: 720 };
    },
  });
const location = {
  getCurrentPosition(fn) {
    located = fn;
  },
  watchPosition(fn) {
    feed = fn;
    active.add(next);
    return next++;
  },
  clearWatch(id) {
    assert(active.delete(id));
  },
};
const point = (x, y) => ({
  x,
  y,
  subtract(d) {
    return point(x - d.x, y - d.y);
  },
});
const map = {
  getBearing: () => bearing,
  setBearing(angle) {
    bearing = angle;
  },
  on() {},
  getZoom: () => 16,
  getSize: () => point(980, 720),
  getContainer: () => element("world"),
  setView() {},
  project: () => point(0, 0),
  unproject: (p) => p,
};
const env = {
  L: {
    Map: { mergeOptions() {} },
    point,
    latLng(lat, lng) {
      return {
        lat,
        lng,
        distanceTo: (p) => 111000 * Math.hypot(p.lat - lat, p.lng - lng),
      };
    },
    divIcon() {},
    marker(p) {
      return {
        addTo() {
          return this;
        },
        remove() {},
        getLatLng() {
          return p;
        },
        setLatLng(pt) {
          p = pt;
        },
        getElement() {
          return null;
        },
      };
    },
  },
  $: element,
  document: { hidden: false },
  navigator: { geolocation: location },
  positionLayer: null,
  follow: false,
  moved: false,
  watch: null,
  navWatch: null,
  options: {},
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  canLocate: () => true,
  mapTools: { clear() {} },
  position: (p) => controller.fix(p),
};
const controller = vm.runInNewContext(source + "\n;setupCompass()", env);
const sample = (lat, lng, heading = null, speed = null, accuracy = 5) => ({
  coords: { latitude: lat, longitude: lng, heading, speed, accuracy },
});
controller.bind(map);
controller.locate();
located(sample(20, 10));
assert.equal(active.size, 0);
controller.locate();
assert.equal(active.size, 1);
feed(sample(20, 10.00001));
assert.equal(bearing, 0);
feed(sample(20, 10.001));
assert(Math.abs(bearing - 270) < 0.01);
feed(sample(20, 10.002, 22, 0));
feed(sample(20, 10.002, 22, 3, 90));
assert(Math.abs(bearing - 270) < 0.01);
feed(sample(20, 10.003, 359, 4));
assert.equal(bearing, 1);
feed(sample(20, 10.004, 1, 4));
assert.equal(bearing, 359);
controller.locate();
assert.equal(active.size, 0);
feed(sample(20, 10.005, 180, 7));
assert.equal(bearing, 0);
for (const stream of ["watch", "navWatch"]) {
  env[stream] = 42;
  controller.locate();
  assert.equal(active.size, 0);
  controller.fix(sample(20, 10.006, 180, 7));
  assert.equal(bearing, 180);
  nodes.turnLeft.onclick();
  controller.fix(sample(20, 10.007, 90, 7));
  assert.equal(bearing, 165);
  nodes.turnRight.onclick();
  assert.equal(bearing, 180);
  nodes.northUp.onclick();
  assert.equal(bearing, 0);
  assert.equal(env[stream], 42);
  env[stream] = null;
}
controller.locate();
controller.reset();
assert.equal(active.size, 0);
assert.equal(bearing, 0);
console.log(
  "Compass, fallback course, manual reset, shared GPS and cleanup passed",
);

// A bottom toolbar reserves vertical room. The right edge follows the
// segment panel, including when the trail cards are folded.
const view = { right: 1440, bottom: 900 };
const dock = element("mapDock");
const panel = element("mapRoutePanel");
dock.getBoundingClientRect = () => ({ left: 1372, top: 20 });
assert.equal(controller.controlEdges(view).right, 1372);
assert.equal(controller.controlEdges(view).bottom, 900);
dock.classList.contains = (name) => name === "horizontal";
dock.getBoundingClientRect = () => ({ left: 579, top: 824 });
panel.getBoundingClientRect = () => ({ left: 1092 });
panel.hidden = false;
assert.equal(controller.controlEdges(view).right, 1092);
assert.equal(controller.controlEdges(view).bottom, 824);
panel.hidden = true;
assert.equal(controller.controlEdges(view).right, 1440);
assert.equal(controller.controlEdges(view).bottom, 824);
console.log("Trail toolbar and side panel bounds passed");

// Run the actual navigation transitions with a simulated GPS watch. Both
// types of guidance must free the search area before the first GPS fix.
const html = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "drive.html"),
  "utf8",
);
const start = html.indexOf("function stopNavigation()");
const end = html.indexOf("function showSelection()", start);
assert(start > 0 && end > start);
const noop = () => {};
const search = { hidden: false };
const control = { style: {}, classList: { add: noop, remove: noop } };
let denied;
const nav = {
  $: (id) => (id === "mapSearch" ? search : control),
  selected: { course: { total: 1000 } },
  canLocate: () => true,
  navWatch: null,
  navArrow: null,
  options: {},
  mapTools: { reset: noop },
  mapTrail: { clear: noop },
  compass: { takeOver: noop, reset: noop },
  routing: { begin: noop, stop: noop },
  navigator: {
    geolocation: {
      watchPosition(_, fail) {
        denied = fail;
        return 0;
      },
      clearWatch: noop,
    },
  },
  fitWorld: noop,
  measure: noop,
  showSelection: noop,
  gpsError: noop,
};
vm.runInNewContext(html.slice(start, end), nav);
nav.navigate();
assert.equal(search.hidden, true);
nav.endNavigation();
assert.equal(search.hidden, false);
nav.navigate(true);
assert.equal(search.hidden, true);
denied({ code: 1 });
assert.equal(search.hidden, false);
console.log("Search visibility during guidance, stop and GPS denial passed");
