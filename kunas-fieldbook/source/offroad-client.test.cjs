const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const read = (path) => fs.readFileSync(require("node:path").join(__dirname, path), "utf8");
const trail = read("ui/trail.js");
const summary = trail.slice(trail.indexOf("  function trailSummary("), trail.indexOf("  function trailFacts("));
const { trailDetails, trailConditions, trailSummary, sameUpload } = vm.runInNewContext(
  trail + read("ui/uploads.js") + summary + ";({trailDetails, trailConditions, trailSummary, sameUpload})",
);
const legacy = {
  description: "Recorded GPS\r\nSegment 2 • Mud\r\nDifficulty 8/10 • Clearance 0 in\r\nDrivetrain: AWD\r\nAccess: Parks &amp; Rec • 2025-05-12\r\nKeep &lt;this&gt;",
};
test("description card shows prose without repeated imported specs", () => {
  const describe = vm.runInNewContext(trail + ";trailDescription");
  const block = "Segment 1 • Sand\nDifficulty 5/10\nDrivetrain: 4WD\nAccess: unverified • 2026-12-27";
  const raw = `Imported GPX\n${block}\n${block.replace("/10", "/10 • Clearance unknown")}`;
  for (const offroad of [undefined, { difficulty: 5 }]) {
    const r = { description: raw, offroad };
    assert.equal(describe(r), "");
    assert.equal(describe({...r, description: raw + "\nCreek &amp; woods.\n\nStay left."}), "Creek & woods.\n\nStay left.");
    assert.equal(r.description, raw);
  }
  assert.equal(describe({offroad:{}, description:"Drivetrain: AWD\nSteep climb"}), "Drivetrain: AWD\nSteep climb");
});
test("legacy details preserve notes, units, zero and source", () => {
  const details = trailDetails(legacy);
  assert.equal(details.notes, "Keep <this>");
  assert.equal(details.source, "Recorded GPS");
  assert.deepEqual(structuredClone(details.offroad), {
    segment: 2, surface: "Mud", difficulty: 8, clearanceIn: 0,
    drivetrain: "AWD", accessSource: "Parks & Rec", verifiedOn: "2025-05-12",
  });
  assert.equal(trailSummary(legacy).difficulty, "8/10");
});
test("partial structured specs never revive cleared legacy values", () => {
  const r = { ...legacy, difficulty: "difficult", offroad: { difficulty: null, surface: "Rock" } };
  assert.equal(trailSummary(r).difficulty, "—");
  assert.equal(trailSummary(r).drive, "—");
  assert.equal(trailDetails(r).offroad.clearanceIn, undefined);
  assert.match(trailConditions(r), /Rock/);
  assert.match(trailConditions(r), /Keep <this>/);
});

const html = read("drive.html");
test("4x4 labels preserve stored 4WD and distinguish lockers", () => {
  for (const text of [html, read("ui/journal.js")]) {
    assert.match(text, /<option value="4WD">4x4<\/option>/);
    assert.match(text, /<option>4x4 Lockers<\/option>/);
  }
  assert.equal(trailSummary({description:"Drivetrain: 4WD"}).drive, "4x4");
  assert.equal(trailSummary({offroad:{drivetrain:"4x4 Lockers"}}).drive, "4x4 Lockers");
});
test("speedometer needle tracks grade boundaries and hides for unrated trails", () => {
  assert.match(html, /id="difficultyNeedle"/);
  let previous = -Infinity;
  for (const n of [1,3,4,6,7,10]) {
    const result = trailSummary({offroad:{difficulty:n}});
    assert.equal(result.rating, n <= 3 ? "Easy" : n <= 6 ? "Intermediate" : "Hard");
    assert(result.angle > previous);
    previous = result.angle;
  }
  assert.equal(trailSummary({offroad:{}}).angle, null);
});
const inline = html.split("<script>")[1].split("</script>")[0];
new vm.Script(inline);
const spec = {
  difficulty: 4, clearanceIn: 8.5, drivetrain: "4WD", surface: "Rock", segment: 2,
  accessSource: "Land & Water", verifiedOn: "2026-03-04",
};

test("guided recording uses specs; create queues a typed, retry-stable form", async () => {
  const controls = { title: { value: "test" }, segment: { value: "2" } };
  const $ = (id) => controls[id] ??= { options: [], querySelector: () => ({}) };
  let queued;
  const scope = {
    $, val: (id) => $(id).value, guide: { ...legacy, offroad: spec },
    state: { actor: "me" }, wrap: (f) => f, preview() {}, selectPart() {},
    track: "track", captured: new Map([["track", { source: "Recorded GPS" }]]),
    enqueue: (path, fields) => { queued = { actor: "me", path, fields }; },
  };
  const guide = inline.slice(inline.indexOf("        if (guide) {"), inline.indexOf("      }\n      track = prepared = file;"));
  const create = inline.slice(inline.indexOf('$("create").onsubmit'), inline.indexOf('$("record").onsubmit'));
  vm.runInNewContext(trail + guide + create, scope);
  await $("create").onsubmit();
  assert.equal(queued.fields.description, "Recorded GPS");
  assert.deepEqual(JSON.parse(queued.fields.offroad), spec);
  const retry = structuredClone(queued);
  assert(sameUpload(queued, retry));
  const send = inline.slice(inline.indexOf("const form = new FormData();", inline.indexOf("async function syncUploads")), inline.indexOf("const result = await request(job.path"));
  const form = vm.runInNewContext(send + "form", { job: retry, FormData });
  assert.deepEqual(JSON.parse(form.get("offroad")), spec);
  retry.fields.offroad = "{}";
  assert(!sameUpload(queued, retry));
});

test("edit clears unknowns, keeps prose and sends the prior specs for conflict checks", () => {
  const revise = read("ui/revise.js");
  const body = revise.slice(revise.indexOf("    const edit = ctx,"), revise.indexOf("    edit.saving = true;"));
  const values = () => ["Name", "", "Unknown", "Unknown", "0", "", "", "", "Keep <this>"];
  for (const base of [legacy, { offroad: spec, description: "Recorded GPS\nKeep &lt;this&gt;" }]) {
    const { source, offroad } = trailDetails(base);
    const ctx = { base, source, before: JSON.stringify(values()) };
    const args = vm.runInNewContext(trail + body + "args", { ctx, values });
    assert.equal(args.description, "Recorded GPS\nKeep &lt;this&gt;");
    assert.deepEqual(JSON.parse(args.baseOffroad), structuredClone(offroad));
    assert.deepEqual(JSON.parse(args.offroad), {
      difficulty: null, clearanceIn: 0, surface: null, drivetrain: null,
      segment: null, accessSource: null, verifiedOn: null,
    });
  }
});

test("trail and drive filters use structured specs, including zero vs unknown", () => {
  const data = new FormData();
  const control = { value: "", append() {}, classList: { toggle() {} }, querySelector: () => ({}),
    elements: { namedItem: () => ({ closest: () => ({ remove() {} }) }) } };
  const filters = vm.runInNewContext(trail + read("ui/journal.js") + ";journalFilters", {
    $: () => control, document: { createElement: () => control }, activity: () => ({ logs: [] }),
    matchMedia: () => ({ addEventListener() {} }), summaries: new Map(), state: {},
    FormData: function () { return data; },
  });
  const rows = [{ ...legacy, offroad: spec }, legacy, { ...legacy, offroad: {} }];
  for (const id of ["trail", "drive"]) {
    const { apply } = filters(id, () => {});
    data.set("level", "middle");
    data.set("terrain", "Rock");
    data.set("drivetrain", "4WD");
    data.set("clearance", "8.5");
    assert.deepEqual(apply(rows), [rows[0]]);
    const locked = { offroad: { ...spec, drivetrain: "4x4 Lockers" } };
    assert.deepEqual(apply([...rows, locked]), [rows[0]]);
    data.set("drivetrain", "4x4 Lockers");
    assert.deepEqual(apply([...rows, locked]), [locked]);
    data.delete("level");
    data.delete("terrain");
    data.delete("drivetrain");
    data.set("clearance", "0");
    assert.deepEqual(apply(rows), [legacy]);
    data.delete("clearance");
    data.set("level", "unknown");
    assert.deepEqual(apply(rows), [rows[2]]);
  }
});


test("map reads the assigned segment, clearance and access without parsing prose", () => {
  const map = read("ui/map-trail.js");
  const start = map.indexOf("  function journal(item");
  assert.doesNotMatch(map, /mapComment|renderComments/);
  assert.doesNotMatch(html, /id="mapComment/);
  assert.match(html, /id="commentForm"/);
  assert.match(html, /id="commentList"/);
  const body = map.slice(start, map.indexOf('    const logs = $("mapLogs")', start));
  const display = {}, facts = [], surfaces = new Map();
  const journal = vm.runInNewContext(trail + body + "}\njournal", {
    activity: () => ({}), text: (id, value) => { display[id] = value; },
    $: () => ({ replaceChildren() {}, append: (...pair) => facts.push(pair) }),
    el: (_, value) => value,
  });
  const r = { description: "Drawn route\nDrivetrain: AWD", offroad: spec };
  journal({ r, course: { legs: [] } }, { ...trailSummary(r), rating: "Easy", label: "Forest" }, surfaces);
  assert(!facts.some(([key]) => key === "Rating" || key === "Location"));
  assert.equal(display.mapDrive, "4x4");
  assert.equal(display.mapClearance, "8.5 in");
  assert.equal(display.trailSurface, "Rock");
  assert.equal(display.mapNotes, "Drivetrain: AWD");
  assert.equal(surfaces.get(2), "Rock");
  assert(facts.some(([key, value]) => key === "Access" && value === spec.accessSource));
  assert(facts.some(([key, value]) => key === "Verified on" && value === spec.verifiedOn));
});

test("explicit legacy unknowns stay unknown even with a generic hiking rating", () => {
  const r = { difficulty: "easy", description: "Imported GPX\nSegment 1 • Unknown\nDifficulty unknown • Clearance unknown\nDrivetrain: Unknown\nAccess: unverified • date unknown" };
  assert.equal(trailSummary(r).difficulty, "—");
  assert.equal(trailDetails(r).notes, "");
  assert.deepEqual(structuredClone(trailDetails(r).offroad), {
    segment: 1, surface: null, difficulty: null, clearanceIn: null,
    drivetrain: null, accessSource: null, verifiedOn: null,
  });
});
