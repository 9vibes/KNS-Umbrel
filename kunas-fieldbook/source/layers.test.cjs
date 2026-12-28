const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const context = { URL };
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, "ui/settings.js"), "utf8"),
  context,
);
const style = context.mapTilerStyle;
const root = "https://api.maptiler.com/maps/";
const satellite = root + "satellite-v4/style.json";
const converted = style(satellite + "?key=fixture-key");
assert.equal(
  converted.url,
  root + "satellite-v4/256/{z}/{x}/{y}.png?key={key}",
);
assert.equal(converted.key, "fixture-key");
assert.equal(converted.name, "MapTiler Satellite v4");
assert.equal(style(satellite + "?key={key}").key, "");
assert.equal(style(satellite).key, "");
assert.equal(
  style(root + "custom_map-2/style.json").url,
  root + "custom_map-2/256/{z}/{x}/{y}.png?key={key}",
);
assert.equal(style(converted.url), null);
assert.equal(style("https://tiles.example.org/maps/base/style.json"), null);
assert.equal(style("http://api.maptiler.com/maps/base/style.json"), null);
assert.throws(() => style(satellite + "?key=a&key=b"), /only the optional key/);
assert.throws(() => style(satellite + "?language=fr"), /only the optional key/);
console.log("MapTiler style conversion and browser key checks passed");
