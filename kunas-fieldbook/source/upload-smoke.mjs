// Use the disposable local test server only. Generate a new driver for each run.
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const root = "http://127.0.0.1:28117/api/v1/";
const initial=process.env.TRAILSPOTR_SETUP_PASSWORD;
assert(initial && initial.length===64);
const password = randomUUID();
let cookie = "pb_auth=other_app; meilisearch_token=other_app";
async function api(path, method = "GET", data, key) {
  const headers = method==="GET"?{}:{"X-TrailSpotr-Request":"1"};
  if (cookie) headers.Cookie = cookie;
  if (key) headers["Idempotency-Key"] = key;
  if (data && !(data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    data = JSON.stringify(data);
  }
  const res = await fetch(root + path, {
    method,
    body: data,
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  assert(res.ok, path + " returned " + res.status);
  for (const c of res.headers.getSetCookie()) {
    assert(
      !/^(pb_auth|meilisearch_token)=/.test(c),
      "Another app's cookies were changed",
    );
  }
  if (res.headers.getSetCookie().some((c) => c.startsWith("fieldbook_auth="))) {
    cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    assert(cookie.includes("fieldbook_auth="));
    assert(res.headers.getSetCookie().some(c=>c.startsWith("fieldbook_auth=")&&/; HttpOnly/i.test(c)));
  }
  return res.json();
}
const setup=(data)=>api("auth/setup","POST",data);
assert.deepEqual(await api("auth/setup"),{pending:true});
await assert.rejects(api("user","PUT",{}),/returned 403/);
await assert.rejects(api("terrain?x=35&y=25"),/returned 401/);
await assert.rejects(setup({action:"verify",initial:randomUUID()}),/returned 403/);
await assert.rejects(api("routing"),/returned 401/);
await assert.rejects(api("routing","POST",{action:"route"}),/returned 401/);
const proof=await setup({action:"verify",initial});
assert.match(proof.username,/^driver[a-z0-9]{10}$/);
const {username,ticket}=proof;
assert(!cookie.includes("fieldbook_auth="));
assert.equal((await api("garage")).actor,null);
const finish=(password,secret=ticket)=>setup({action:"finish",email:username+"@example.com",ticket:secret,password,passwordConfirm:password});
for(const weak of ["short","password123456789","aaaaaaaaaaaaaaaa",initial]){
 await assert.rejects(finish(weak),/returned 400/);
}
await assert.rejects(finish(password,"x".repeat(64)),/returned 403/);
const completed=await Promise.allSettled([finish(password),finish(password)]);
// Race the same completion twice in the actual smoke test.
assert.equal(completed.filter(r=>r.status==="fulfilled").length,1);
assert.deepEqual(await api("auth/setup"),{pending:false});
await assert.rejects(setup({action:"verify",initial}),/returned 403/);
await assert.rejects(finish(password),/returned 403/);
await assert.rejects(api("auth/login","POST",{username,password:initial}),/returned 40[01]/);
console.log("One-time setup, concurrent completion, registration and guest access checks passed");
await api("auth/login", "POST", { username, password });
cookie += "; pb_auth=other_session; meilisearch_token=other_session";
const { actor } = await api("garage");
assert(actor);
// Install a small real extract on the disposable CI volume. This also
// tests the Linux binaries and their libraries in the read-only image.
const routeRequest = data => api("routing","POST",data);
const snapshot = await api("routing");
assert.equal(snapshot.items.length,0);
assert(snapshot.threads.light>=1 && snapshot.threads.light<=2);
assert(snapshot.threads.auto>=1 && snapshot.threads.auto<=16);
assert(snapshot.threads.fast>=snapshot.threads.auto && snapshot.threads.fast<=16);
assert(snapshot.catalog.some(r=>r.id==="florida"));
await assert.rejects(routeRequest({action:"install",id:"unknown",version:""}),/returned 422/);
const trip={action:"route",mode:"road",points:[[43.7384,7.4246],[43.7481,7.4360]]};
await assert.rejects(routeRequest(trip),/returned 422/);
await routeRequest({action:"install",id:"monaco",speed:"fast",version:snapshot.version});
let updated;
for(let i=0;i<150;i++){
  await new Promise(resolve=>setTimeout(resolve,1000));
  updated=await api("routing");
  if(!updated.busy)break;
}
assert.equal(updated.items[0]?.id,"monaco",updated.message);
const result=await routeRequest(trip);
assert(result.line.length>5 && result.steps.length>1 && result.seconds>0);
const matched=await routeRequest({action:"match",mode:"road",points:result.line});
assert(matched.steps.length>1 && Math.abs(matched.meters-result.meters)<100);
assert((await routeRequest({...trip,mode:"track"})).line.length>5);
await assert.rejects(routeRequest({...trip,points:[[43.73,7.42],[41,-75]]}),/returned 422/);
await assert.rejects(routeRequest({...trip,points:[[99,0],[0,0]]}),/returned 422/);
console.log("Bundled Valhalla route, directions, matching and coverage checks passed");
const track =
  '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Fieldbook" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="38.575" lon="-109.555"><name>Lookout</name></wpt><trk><trkseg><trkpt lat="38.57" lon="-109.55"><time>2026-09-12T15:00:00Z</time></trkpt><trkpt lat="38.58" lon="-109.56"><time>2026-09-12T16:27:00Z</time></trkpt></trkseg></trk></gpx>';
async function upload(key, xml, source = "Imported GPX") {
  const form = new FormData();
  form.append("author", actor);
  form.append("name", "Test GPX");
  form.append("description", source);
  form.append("public", "false");
  form.append(
    "gpx",
    new Blob([xml], { type: "application/gpx+xml" }),
    "test.gpx",
  );
  const saved = await api("trail/form", "PUT", form, key);
  assert(saved.id && saved.gpx && saved.public === false);
  return saved.id;
}
const key = randomUUID();
const original = await upload(key, track);
assert.equal(await upload(key, track), original);
assert.notEqual(
  await upload(randomUUID(), track.replace("38.58", "38.59")),
  original,
);
assert.equal((await api("garage")).routes.length, 2);
console.log("Private GPX import, retry and same-name second trail passed");

// A solid-color 8 px JPEG keeps this test independent of camera files.
const jpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCADpj/2Q==",
  "base64",
);
// Exercise the same bundled browser code the image actually serves.
const scripts = await Promise.all(
  ["waypoints/exif-reader.js", "waypoints/symbols.js", "ui/waypoint.js"].map(
    async (path) => {
      const r = await fetch(new URL("/" + path, root));
      assert(r.ok);
      return r.text();
    },
  ),
);
const browser = { window: {}, ArrayBuffer, DataView, Uint8Array, TextDecoder };
const locate = runInNewContext(
  scripts.join("\n;\n") + "\n;waypointLocation",
  browser,
);
assert(browser.window.waypointSymbols.campground);
assert(Object.keys(browser.window.waypointSymbols).length > 1300);
const exif = Buffer.from(
  "RXhpZgAATU0AKgAAAAgAAYglAAQAAAABAAAAGgAAAAAABAABAAIAAAACUwAAAAACAAUAAAADAAAATAADAAIAAAACVwAAAAAEAAUAAAADAAAAZAAAACEAAAABAAAAHgAAAAEAAAAAAAAAAQAAADwAAAABAAAADwAAAAEAAAAAAAAAAQ==",
  "base64",
);
const header = Buffer.from([255, 216, 255, 225, 0, 0]);
header.writeUInt16BE(exif.length + 2, 4);
const point = await locate(new Blob([header, exif, jpeg.subarray(2)]));
assert.equal(point?.lat, -33.5);
assert.equal(point?.lng, -60.25);
assert.equal(await locate(new Blob([jpeg])), null);
assert.equal(await locate(new Blob([jpeg.subarray(0, 7)])), null);
console.log("Photo GPS, missing tags and icon catalog passed");
for (const kind of ["comment", "cover", "waypoint"]) {
  const changeKey = randomUUID().replaceAll("-", "");
  const form = new FormData();
  for (const [field, value] of Object.entries({
    author: actor,
    trail: original,
    kind,
    text: "Lookout",
    lat: "38.575",
    lon: "-109.555",
    distance_from_start: "710",
  }))
    form.append(field, value);
  if (kind !== "comment")
    form.append(
      "photos",
      new Blob([jpeg], { type: "image/jpeg" }),
      "point.jpg",
    );
  const save = () => api("garage/" + original, "PUT", form, changeKey);
  if (kind === "waypoint") {
    form.set("icon", "not-a-valid-icon");
    await assert.rejects(save, /returned 400/);
    form.set("icon", "campground");
  }
  const created = await save();
  assert(created.id);
  assert.equal((await save()).id, created.id);
  if (kind === "waypoint") {
    form.set("icon", "camera");
    await assert.rejects(save, /returned 409/);
  }
}
const { routes, waypoints, comments } = await api("garage");
const trail = routes.find((r) => r.id === original);
assert.equal(trail.public, false);
assert.equal(trail.location, "Moab, Utah, United States");
assert.equal(trail.duration, 5220);
console.log("Offline trailhead and elapsed time passed");
assert.equal(trail.photos.filter((name) => name.startsWith("fb")).length, 1);
assert.equal(waypoints.length, 1);
assert.equal(waypoints[0].photos.length, 1);
assert.equal(waypoints[0].trail, original);
assert.equal(waypoints[0].icon, "campground");
assert.equal(waypoints[0].lat, 38.575);
assert.equal(comments.length, 1);
assert.equal(comments[0].text, "Lookout");
assert.equal(comments[0].trail, original);
console.log(
  "Trail cover, photo waypoint and comment with repeated saves passed",
);

async function pointChange(kind, extras) {
  const form = new FormData();
  for (const [field, value] of Object.entries({
    kind,
    author: actor,
    trail: original,
    text: "Camp",
    icon: "flag",
    lat: "38.57",
    lon: "-109.55",
    distance_from_start: "0",
    ...extras,
  }))
    form.append(field, value);
  const key = randomUUID().replaceAll("-", "");
  const save = () => api("garage/" + original, "PUT", form, key);
  const { id } = await save();
  assert(id);
  assert.equal((await save()).id, id);
  return id;
}
const target = await pointChange("waypoint");
const getPoint = async () =>
  (await api("garage")).waypoints.find((w) => w.id === target);
const before = await getPoint();
assert.equal(before.photos.length, 0);
await pointChange("waypointEdit", {
  target,
  revision: before.updated,
  text: "Gate",
});
const after = await getPoint();
assert.equal(after.name, "Gate");
await pointChange("waypointDelete", { target, revision: after.updated });
assert.equal(await getPoint(), undefined);
await pointChange("waypointDelete", { source: trail.gpx + ":0" });
assert.equal((await api("garage")).skipped.length, 1);
console.log("Photo-free waypoints, editing, deletion and GPX overrides passed");

const terrain = await fetch(root + "terrain?x=35&y=25", {
  headers: { Cookie: cookie },
});
assert.equal(terrain.status, 200);
assert.equal((await terrain.arrayBuffer()).byteLength, 122 * 122 * 2);
await assert.rejects(api("terrain?x=999&y=12"), /returned 400/);
const editForm = new FormData();
for (const [field, value] of Object.entries({
  kind: "trailEdit",
  author: actor,
  trail: original,
  name: "Updated route",
  description:
    "Imported GPX\nDifficulty 5/10 • Clearance unknown\nDrivetrain: 4WD",
  baseName: trail.name,
  baseDescription: trail.description,
  baseGpx: trail.gpx,
  baseSkipped: JSON.stringify([trail.gpx + ":0"]),
}))
  editForm.set(field, value);
editForm.append(
  "gpx",
  new Blob([track.replace(/<wpt.*?<\/wpt>/, "").replace("38.58", "38.585")], {
    type: "application/gpx+xml",
  }),
  "updated.gpx",
);
const editKey = randomUUID().replaceAll("-", "");
const replace = (key = editKey) =>
  api("garage/" + original, "PUT", editForm, key);
const saved = await replace();
assert.equal(saved.id, original);
assert.notEqual(saved.gpx, trail.gpx);
assert.deepEqual(await replace(), saved);
await assert.rejects(replace(randomUUID().replaceAll("-", "")), /returned 409/);
const garage = await api("garage"),
  edited = garage.routes.find((r) => r.id === original);
assert.equal(garage.routes.length, 2);
assert.equal(edited.author, actor);
assert.equal(edited.name, "Updated route");
assert.equal(edited.duration, 5220);
assert.equal(edited.public, false);
assert.deepEqual(edited.photos, trail.photos);
assert.deepEqual(garage.waypoints[0].photos, waypoints[0].photos);
assert.equal(garage.comments[0].text, "Lookout");
console.log(
  "Terrain, in-place edit, stale file, replay and attachment checks passed",
);

// An import can have timestamps and the same creator as a recording.
async function driveAction(id, kind, extra = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    author: actor,
    trail: id,
    kind,
    ...extra,
  }))
    form.set(k, v);
  return api("garage/" + id, "PUT", form, randomUUID().replaceAll("-", ""));
}
await assert.rejects(
  driveAction(original, "trailEdit", { author: "other-driver" }),
  /returned 403/,
);
await assert.rejects(driveAction(original, "promoteDrive"), /returned 400/);
const driveId = await upload(
  randomUUID(),
  track.replace("38.58", "38.581"),
  "Recorded GPS\nDrivetrain: 4WD",
);
const recording = (await api("garage")).routes.find((r) => r.id === driveId);
assert.equal(recording.author, actor);
await assert.rejects(
  driveAction(driveId, "trailEdit", {
    name: recording.name,
    description: recording.description,
    baseName: recording.name,
    baseDescription: recording.description,
    baseGpx: recording.gpx,
    gpx: new File([track], "replace.gpx", { type: "application/gpx+xml" }),
  }),
  /returned 409/,
);
await driveAction(driveId, "waypoint", {
  text: "Ridge camp",
  icon: "campground",
  lat: "38.575",
  lon: "-109.55",
  distance_from_start: "20",
});
await driveAction(driveId, "comment", { text: "Personal notes" });
const copy = await driveAction(driveId, "promoteDrive");
assert.notEqual(copy.id, driveId);
assert.equal((await driveAction(driveId, "promoteDrive")).id, copy.id);
const afterCopy = await api("garage");
const reusable = afterCopy.routes.find((r) => r.id === copy.id);
assert.equal(afterCopy.routes.length, 4);
assert.equal(reusable.public, false);
assert.equal(reusable.duration, recording.duration);
assert.equal(reusable.description, "From drive\nDrivetrain: 4WD");
assert.equal(
  afterCopy.routes.find((r) => r.id === driveId).promotedTrail,
  copy.id,
);
assert.equal(afterCopy.waypoints.filter((w) => w.trail === copy.id).length, 1);
assert(!afterCopy.comments.some((c) => c.trail === copy.id));
console.log(
  "GPS-only promotion, recording protection, private copy and retry checks passed",
);

// Exercise settings on the disposable account. Re-authenticate and ensure
// the actor and its saved collection have not changed with its credentials.
const { accountId, settingsId } = await api("garage");
assert(accountId && settingsId);
const newName = username + "x",
  nextMail = newName + "@example.com",
  newPassword = randomUUID();
const userPath = "user/" + accountId;
await api("settings/" + settingsId, "POST", { unit: "imperial" });
await api(userPath, "POST", { username: newName });
await assert.rejects(api(userPath,"POST",{oldPassword:password,password:"password123456789",passwordConfirm:"password123456789"}),/returned 400/);
await api(userPath + "/email", "POST", {
  email: nextMail,
  currentPassword: password,
});
await api(userPath, "POST", {
  oldPassword: password,
  password: newPassword,
  passwordConfirm: newPassword,
});
cookie = "";
await api("auth/login", "POST", { username: newName, password: newPassword });
const changed = await api("garage");
assert.equal(changed.actor, actor);
assert.equal(changed.email, nextMail);
assert.equal(changed.unit, "imperial");
assert.equal(changed.routes.length, afterCopy.routes.length);
console.log(
  "Account, email, password, unit preferences and renewed login passed",
);

// Phone autofill can change capitalization. Verify the browser cookie still
// opens the same private library after an email change and a fresh login.
cookie = "";
const lateGuest = await fetch(root + "garage");
assert.equal((await lateGuest.json()).actor, null);
assert(!lateGuest.headers.getSetCookie().some(c => c.startsWith("fieldbook_auth=")));
const mobileSession = await api("auth/login", "POST", {
  email: nextMail.toUpperCase(),
  password: newPassword,
  remember: false
});
const mobile = await api("garage");
assert.equal(mobile.actor, actor);
assert.equal(mobile.accountId, accountId);
assert.equal(mobile.routes.length, changed.routes.length);
console.log("Mobile email sign-in and saved trails passed");

// Simulate a browser discarding all the sign-in cookies. The tab can
// still verify the account and read its protected files without a cookie.
const tabHeaders = { "X-Fieldbook-Session": mobileSession.token };
const tabResponse = await fetch(root + "garage", { headers: tabHeaders });
assert.equal(tabResponse.status, 200);
assert.equal(tabResponse.headers.get("X-Fieldbook-Account"), accountId);
assert.match(tabResponse.headers.get("Cache-Control"), /no-store/);
assert.equal(tabResponse.headers.getSetCookie().length, 0);
assert(!tabResponse.headers.has("X-Fieldbook-Session"));
const tabGarage = await tabResponse.json();
assert.equal(tabGarage.actor, actor);
assert.equal(tabGarage.routes.length, mobile.routes.length);
const privateTrail = tabGarage.routes.find(r => r.gpx && !r.public);
assert(privateTrail);
const gpxResponse = await fetch(root + "files/trails/" + privateTrail.id + "/" +
  encodeURIComponent(privateTrail.gpx), { headers: tabHeaders, redirect: "error" });
assert.equal(gpxResponse.status, 200);
assert.match(await gpxResponse.text(), /<gpx/);
const tabTerrain = await fetch(root + "terrain?x=35&y=25", { headers: tabHeaders });
assert.equal(tabTerrain.status, 200);
await tabTerrain.arrayBuffer();
// The server must not silently adopt the valid cookie on an invalid tab request.
const rejected = await fetch(root + "garage", {
  headers: { Cookie: cookie, "X-Fieldbook-Session": "expired" },
});
assert.equal(rejected.status, 401);
assert.equal(rejected.headers.getSetCookie().length, 0);
console.log("Cookie-free sign-in, private GPX, terrain and session isolation passed");

// A stale journal.js can break authenticated startup even after a valid
// login. Verify the compressed page asks for matching, versioned assets.
const { createHash } = await import("node:crypto");
const page = await (await fetch(new URL("/drive.html", root))).text();
assert(page.includes("TrailSpotr"));
assert(!page.includes("Explore as guest"));
const files = [...page.matchAll(/(?:src|href)="(\/[^"]+?\.(?:js|css)(?:\?[^"]*)?)"/g)];
assert(files.some(([, path]) => path.startsWith("/ui/session.") && path.endsWith(".js")));
assert(files.some(([, path]) => path.startsWith("/ui/journal.") && path.endsWith(".js")));
for (const [, path] of files) {
  const match = path.match(/\.([a-f0-9]{16})\.(?:js|css)$/);
  assert(match, "Missing asset fingerprint for " + path);
  const asset = await fetch(new URL(path, root));
  assert.equal(asset.status, 200);
  const bytes = new Uint8Array(await asset.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex").slice(0, 16), match[1]);
}
console.log("Verified", files.length, "versioned TrailSpotr scripts and styles");
