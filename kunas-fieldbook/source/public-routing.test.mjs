import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(
  new URL("./ui/valhalla.js", import.meta.url),
  "utf8",
);
const host = "https://maps.example.org/custom";
const self = { location: { origin: "https://app.example.org" } };
const calls = [];
const leg = {
  shape: "??AA",
  maneuvers: [{ begin_shape_index: 0, instruction: "Continue", time: 10 }],
};
let reply = () =>
  Response.json({ trip: { summary: { time: 10 }, legs: [leg] } });
const fetch = async (url, options) => {
  calls.push(url);
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.mode, "cors");
  if (url.endsWith("/status")) {
    assert.equal(options.method, "GET");
    assert(!options.body);
    return Response.json({ version: "3.9.3-test" });
  }
  assert.equal(options.method, "POST");
  assert.deepEqual(Object.keys(options.headers), ["Content-Type"]);
  const params = JSON.parse(options.body);
  assert.equal(params.costing, "auto");
  assert.equal(params.shape_format, "polyline6");
  assert(!options.body.includes("private"));
  if (url.endsWith("/route")) {
    assert.equal(params.costing_options.auto.use_tracks, 1);
    assert.equal(params.locations.length, 2);
    assert(!params.shape);
  } else {
    assert.equal(params.costing_options.auto.use_tracks, 0);
    assert.equal(params.shape_match, "map_snap");
    assert.equal(params.shape.length, 2);
    assert(!params.locations);
  }
  return reply();
};
const { run, base } = runInNewContext(script + "\npublicValhalla", {
  self,
  URL,
  TextDecoder,
  fetch,
});
for (const path of ["", "/", "/route/", "/status", "/trace_route"])
  assert.equal(base(host + path), host);
for (const url of [
  "http://maps.example.org",
  host + "?key=private",
  host + "#private",
  "https://user@maps.example.org",
  "https://app.example.org",
  "https://localhost",
  "https://127.0.0.1",
  "https://house.local",
  "https://[::1]",
  "https://wrong..org",
  "https://maps.example.org\\bad",
]) {
  assert.equal(base(url), "");
  await assert.rejects(
    run({ server: url, body: { action: "status" } }),
    /HTTPS/,
  );
}
const invoke = (body) => run({ server: host, body });
const route = {
  action: "route",
  mode: "track",
  points: [
    [0, 0],
    [0.000001, 0.000001],
  ],
  name: "private",
};
await assert.rejects(
  invoke({
    ...route,
    points: [
      [0, 0],
      [95, 0],
    ],
  }),
  /points/,
);
assert.equal(calls.length, 0);
assert.equal((await invoke({ action: "status" })).version, "3.9.3-test");
assert.equal((await invoke(route)).line[1][0], 0.000001);
assert.equal(
  (await invoke({ ...route, action: "match", mode: "road" })).steps[0].text,
  "Continue",
);
assert.deepEqual(calls, [
  host + "/status",
  host + "/route",
  host + "/trace_route",
]);
reply = () => new Response(null, { status: 429 });
await assert.rejects(invoke(route), /rate limit/);
reply = () => new Response("<html>Login</html>");
await assert.rejects(invoke(route), /Unexpected/);
reply = () =>
  Response.json({
    trip: { summary: { time: 10 }, legs: [{ ...leg, shape: "!" }] },
  });
await assert.rejects(invoke(route), /Unexpected/);
reply = () =>
  Response.json({
    trip: {
      summary: { time: 10 },
      legs: [
        {
          ...leg,
          maneuvers: [
            { begin_shape_index: 222, time: 10, instruction: "Ignore" },
          ],
        },
      ],
    },
  });
await assert.rejects(invoke(route), /Unexpected/);
console.log(
  "Public Valhalla status, route, matching, privacy and error handling passed",
);
