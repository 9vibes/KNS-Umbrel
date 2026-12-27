// Use the disposable local test server only. Generate a new driver for each run.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const root = "http://127.0.0.1:28117/api/v1/";
const username = "driver" + randomUUID().slice(0, 8);
const password = randomUUID();
let cookie = "pb_auth=other_app; meilisearch_token=other_app";
async function api(path, method = "GET", data, key) {
  const headers = {};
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
  if (path === "auth/login") {
    cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    assert(cookie.includes("fieldbook_auth="));
  }
  return res.json();
}
await api("user", "PUT", {
  username,
  password,
  passwordConfirm: password,
  email: username + "@example.com",
});
await api("auth/login", "POST", { username, password });
cookie += "; pb_auth=other_session; meilisearch_token=other_session";
const { actor } = await api("garage");
assert(actor);
const track =
  '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Fieldbook" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="38.57" lon="-109.55"/><trkpt lat="38.58" lon="-109.56"/></trkseg></trk></gpx>';
async function upload(key, xml) {
  const form = new FormData();
  form.append("author", actor);
  form.append("name", "Test GPX");
  form.append("description", "Imported GPX");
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
