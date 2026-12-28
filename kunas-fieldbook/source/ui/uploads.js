"use strict";

// A retry must use the original receipt key and multipart payload. The browser
// can report a different MIME type on reselection, so compare the file itself.
function sameUpload(a, b) {
  if (a.actor !== b.actor || a.path !== b.path) return false;
  const fields = Object.keys(a.fields);
  if (fields.length !== Object.keys(b.fields).length) return false;
  return fields.every((key) => {
    const x = a.fields[key],
      y = b.fields[key];
    if (x === y) return true;
    if (
      !(x?.bytes instanceof ArrayBuffer && y?.bytes instanceof ArrayBuffer) ||
      x.name !== y.name ||
      x.bytes.byteLength !== y.bytes.byteLength
    )
      return false;
    const left = new Uint8Array(x.bytes),
      right = new Uint8Array(y.bytes);
    for (let i = 0; i < left.length; i++)
      if (left[i] !== right[i]) return false;
    return true;
  });
}

// Serialize lookup + insert across tabs without changing the v1 database.
// Walk one entry at a time so a queue of large GPX files doesn't need copying.
function findOrQueue(db, job) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pending", "readwrite");
    const pending = tx.objectStore("pending");
    let key = job.key;
    const scan = pending.openCursor();
    scan.onsuccess = () => {
      const cursor = scan.result;
      if (!cursor) pending.add(job);
      else if (sameUpload(cursor.value, job)) key = cursor.primaryKey;
      else cursor.continue();
    };
    tx.oncomplete = () => resolve(key);
    tx.onabort = () => reject(tx.error);
  });
}

// Only display known diagnostics. A proxy may return a login page or HTML.
function uploadProblem(status, body) {
  const data = body?.data || body?.detail;
  const code = data?.gpx?.code;
  if (status === 401)
    return "Sign in again with the same TrailSpotr account to resume uploads.";
  if (status === 200 || status === 403)
    return "Sign in to Umbrel and TrailSpotr again, then retry.";
  if (status === 409)
    return "Upload conflict. Check your saved trails before trying again.";
  if (
    status === 413 ||
    code === "validation_gpx_too_large" ||
    code === "validation_file_size_limit"
  )
    return "The server rejected the file size. Try a smaller file.";
  if (status === 429) return "Too many requests. Wait a minute and retry.";
  if (status >= 500)
    return (
      "Server unavailable (" +
      status +
      "). Retry when TrailSpotr is back online."
    );
  if (code === "validation_gpx_too_complex")
    return "This GPX is too complex. Split the track into smaller files.";
  if (code === "validation_gpx_truncated")
    return "The GPX is incomplete. Export it again from the original app.";
  if (data?.gpx || body?.message === "gpx_unusable")
    return "The server couldn't read this GPX. Export it again as a GPX track.";
  if (data?.name) return "Check the trail name and save again.";
  if (data?.photos) return "Check the drive photo format and size.";
  if (data?.trail || status === 404)
    return "Check that the trail is still available to this account.";
  return "Upload rejected (" + status + "). Check the file and trail details.";
}
