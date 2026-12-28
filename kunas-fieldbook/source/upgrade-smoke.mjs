// Run only with the disposable volumes created by upgrade-smoke.sh.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const mode = process.argv[2];
const file = process.env.FIXTURE;
const root = 'http://127.0.0.1:28118/api/v1/';
let cookie = '';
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
const track =
  '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Fieldbook" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="38.575" lon="-109.555"><name>Lookout</name></wpt><trk><trkseg><trkpt lat="38.57" lon="-109.55"><time>2026-09-12T15:00:00Z</time></trkpt><trkpt lat="38.58" lon="-109.56"><time>2026-09-12T16:27:00Z</time></trkpt></trkseg></trk></gpx>';

const description = 'Imported GPX\nSegment 1 • Sand\nDifficulty 6/10 • Clearance 10.5 in\nDrivetrain: 4WD\nAccess: USFS • 2026-01-10';
const note = 'My notebook: Difficulty 11/10, maybe? Keep this text.';
const expected = {segment:1, surface:'Sand', difficulty:6, clearanceIn:10.5, drivetrain:'4WD', accessSource:'USFS', verifiedOn:'2026-01-10'};
const state = mode === 'seed' ? {} : JSON.parse(readFileSync(file, 'utf8'));
function save() { writeFileSync(file, JSON.stringify(state), {mode:0o600}); }
if (mode === 'seed') {
  const {username,ticket} = await setup({action:'verify',initial:process.env.TRAILSPOTR_SETUP_PASSWORD});
  state.username = username;
  state.password = randomUUID();
  await setup({action:'finish',ticket,email:username+'@example.com',password:state.password,passwordConfirm:state.password});
}
const guest = await api('garage');
assert.equal(guest.actor,null);
assert.equal(guest.routes?.length || 0, 0);
await api('auth/login','POST',{username:state.username,password:state.password});
const {actor, routes} = await api('garage');
assert(actor);
async function upload(name,body,lat,spec) {
  const f = new FormData();
  for (const [k,v] of Object.entries({name,author:actor,description:body,public:'false'})) f.append(k,v);
  if (spec) f.append('offroad',JSON.stringify(spec));
  f.append('gpx',new Blob([track.replace('38.58',lat)],{type:'application/gpx+xml'}),'track.gpx');
  const r = await api('trail/form','PUT',f,randomUUID());
  assert(r.id && r.gpx && r.public === false);
  return r.id;
}
if (mode === 'seed') {
  state.id = await upload('Existing trail',description,'38.58');
  state.note = await upload('Unknown trail',note,'38.59');
  save();
} else {
  const old = routes.find(r=>r.id===state.id);
  const unknown = routes.find(r=>r.id===state.note);
  assert.equal(old.description,description);
  assert.equal(unknown.description,note);
  assert.equal(routes.length, mode==='restart' ? 3 : 2);
  if (mode !== 'rollback') {
    for (const [key,value] of Object.entries(expected)) assert.equal(old.offroad?.[key],value,key);
    assert.equal(unknown.offroad?.difficulty ?? null,null);
    if (mode === 'upgrade') {
      state.structured = await upload('Structured','Imported GPX','38.60',{...expected,difficulty:3});
      save();
    } else {
      const fresh = routes.find(r=>r.id===state.structured);
      assert.equal(fresh.offroad.difficulty,3);
      assert.equal(fresh.offroad.clearanceIn,10.5);
    }
  }
}
console.log('TrailSpotr data check passed:',mode);
