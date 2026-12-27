const assert = require("node:assert/strict");
const source = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "ui", "uploads.js"),
  "utf8",
);
const { sameUpload, uploadProblem } = require("node:vm").runInNewContext(
  source + ";({sameUpload,uploadProblem})",
  { ArrayBuffer, Uint8Array },
);
const file = (last = 3) => ({
  name: "same.gpx",
  type: "",
  bytes: new Uint8Array([1, 2, last]).buffer,
});
const trail = {
  actor: "driver",
  path: "trail/form",
  fields: {
    author: "driver",
    name: "Trail",
    description: "Imported GPX",
    public: "false",
    gpx: file(),
  },
};
assert(sameUpload(trail, structuredClone(trail)));
assert(
  sameUpload(trail, {
    ...trail,
    fields: {
      ...trail.fields,
      gpx: { ...file(), type: "application/gpx+xml" },
    },
  }),
);
for (const patch of [
  { name: "Another" },
  { description: "Edited" },
  { gpx: file(4) },
  { gpx: { ...file(), name: "other.gpx" } },
  { extra: "value" },
]) {
  const other = { ...trail, fields: { ...trail.fields, ...patch } };
  assert(!sameUpload(trail, other));
  assert(!sameUpload(other, trail));
}
assert(!sameUpload(trail, { ...trail, path: "summit-log/form" }));
assert(!sameUpload(trail, { ...trail, actor: "someoneElse" }));
const drive = {
  actor: "driver",
  path: "summit-log/form",
  fields: {
    author: "driver",
    trail: "one",
    text: "Gravel",
    date: "2026-01-02",
    gpx: file(),
    photos: file(),
  },
};
assert(sameUpload(drive, structuredClone(drive)));
for (const patch of [
  { trail: "two" },
  { date: "2026-01-03" },
  { text: "Sand" },
  { photos: file(8) },
  { gpx: file(7) },
])
  assert(
    !sameUpload(drive, { ...drive, fields: { ...drive.fields, ...patch } }),
  );
assert.match(
  uploadProblem(400, { data: { gpx: { code: "validation_gpx_truncated" } } }),
  /incomplete/,
);
assert.match(
  uploadProblem(400, {
    detail: { gpx: { code: "validation_gpx_too_complex" } },
  }),
  /complex/,
);
assert.match(uploadProblem(413), /size/);
assert.match(uploadProblem(401), /Sign in/);
assert.doesNotMatch(
  uploadProblem(500, { message: "private input" }),
  /private input/,
);
console.log(
  "GPX and drive matching, driver isolation and upload diagnostics passed",
);
