"use strict";

// A batch uses the same owner-scoped outbox, GPX parser and receipt keys
// as Plan. Keep it independent of the active editor and recorder.
function setupTrailTransfer() {
  const input = $("bulkFiles"),
    progress = $("transferProgress"),
    issues = $("transferIssues"),
    status = $("transferStatus"),
    link = $("saveArchive");
  const limit = 12000000;
  let task = null,
    archiveUrl = "";
  function summary() {
    const count = trails().length;
    $("exportSummary").textContent = count
      ? count +
        (count === 1 ? " saved trail" : " saved trails") +
        " · One GPX per trail in a ZIP archive."
      : "No saved trails to export yet.";
    $("bulkExport").disabled = !!task || !count;
  }
  function release() {
    if (archiveUrl) URL.revokeObjectURL(archiveUrl);
    archiveUrl = "";
    link.removeAttribute("href");
    link.hidden = true;
  }
  function clearFiles() {
    input.value = "";
    $("bulkSelection").hidden = true;
  }
  function close() {
    if (task) return;
    release();
    clearFiles();
    issues.replaceChildren();
    $("transferResults").hidden = true;
  }
  function reset() {
    task?.controller.abort();
    task = null;
    close();
    $("bulkPick").disabled = $("bulkImport").disabled = false;
  }
  function check(run) {
    if (
      task !== run ||
      state.actor !== run.actor ||
      run.controller.signal.aborted
    )
      throw Error("Stopped.");
  }
  function report(file, message) {
    const line = document.createElement("li");
    line.textContent = file + " — " + message;
    issues.append(line);
  }
  function start(message, max) {
    if (task || !state.actor || shared) return;
    task = { actor: state.actor, controller: new AbortController() };
    $("bulkExport").disabled =
      $("bulkImport").disabled =
      $("bulkPick").disabled =
        true;
    $("stopTransfer").hidden = false;
    $("transferResults").hidden = progress.hidden = false;
    issues.replaceChildren();
    release();
    status.textContent = message;
    progress.max = max || 1;
    progress.value = 0;
    $("transferResults").scrollIntoView({ block: "nearest" });
    return task;
  }
  function done(run) {
    if (task !== run) return;
    task = null;
    $("bulkPick").disabled = $("bulkImport").disabled = false;
    $("stopTransfer").hidden = progress.hidden = true;
    summary();
  }
  $("stopTransfer").onclick = () => {
    task?.controller.abort();
    status.textContent = "Stopping…";
  };
  function clean(name) {
    return (
      name
        .replace(/\.gpx$/i, "")
        .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
        .trim()
        .replace(/^[. ]+|[. ]+$/g, "") || "Trail"
    );
  }
  function filename(name, used) {
    const root = Array.from(clean(name)).slice(0, 60).join("");
    let candidate = root,
      number = 1;
    while (used.has(candidate.toLowerCase()))
      candidate = root + " (" + ++number + ")";
    used.add(candidate.toLowerCase());
    return candidate + ".gpx";
  }
  $("bulkExport").onclick = async () => {
    const run = start("Checking saved trails…", trails().length);
    if (!run) return;
    try {
      const latest = await request("garage");
      check(run);
      if (latest?.actor !== run.actor)
        throw Error("Sign in again to export your trails.");
      const rows = latest.routes.filter((r) => !recordedDrive(r));
      if (!rows.length) throw Error("There are no saved trails.");
      const used = new Set(),
        chunks = [];
      let count = 0;
      progress.max = rows.length;
      // Stream one private track at a time into the ZIP. Keep only the
      // compressed chunks for completed tracks, never the whole library XML.
      const zip = new fflate.Zip((error, chunk) => {
        if (error) throw error;
        chunks.push(new Blob([chunk]));
      });
      for (const [index, r] of rows.entries()) {
        check(run);
        status.textContent =
          "Exporting " + (index + 1) + " of " + rows.length + " · " + r.name;
        let raw;
        try {
          if (!r.gpx) throw Error();
          const response = await fieldbookSession.fetch(
            media("trails", r, r.gpx),
            {
              cache: "no-store",
              redirect: "error",
              signal: run.controller.signal,
            },
          );
          if (!response.ok) throw Error();
          raw = new Uint8Array(await response.arrayBuffer());
          if (
            !raw.length ||
            !/<(?:\w+:)?gpx(?:\s|>)/i.test(
              new TextDecoder().decode(raw.subarray(0, 65536)),
            )
          )
            throw Error();
        } catch {
          check(run);
          report(r.name, "GPX unavailable. Reconnect and retry.");
          progress.value = index + 1;
          continue;
        }
        check(run);
        const file = new fflate.ZipDeflate(filename(r.name, used), {
          level: 5,
        });
        zip.add(file);
        file.push(raw, true);
        count++;
        progress.value = index + 1;
      }
      if (!count)
        throw Error("No GPX files were available. No ZIP was created.");
      zip.end();
      archiveUrl = URL.createObjectURL(
        new Blob(chunks, { type: "application/zip" }),
      );
      link.href = archiveUrl;
      link.download =
        "TrailSpotr-trails-" + new Date().toISOString().slice(0, 10) + ".zip";
      link.hidden = false;
      status.textContent =
        count +
        " of " +
        rows.length +
        " trails ready." +
        (count < rows.length
          ? " ZIP is incomplete. See skipped files below."
          : "");
      if (
        $("settings").open &&
        !$("transferPanel").hidden &&
        count === rows.length
      )
        link.click();
    } catch (error) {
      if (task === run)
        status.textContent = run.controller.signal.aborted
          ? "Export stopped."
          : error instanceof TypeError
            ? "Reconnect to Umbrel to download your trails."
            : error.message;
    } finally {
      done(run);
    }
  };
  $("bulkPick").onclick = () => input.click();
  input.onchange = () => {
    // WebKit may make a selected File unreadable once connectivity drops.
    // Snapshot ordinary selections early and read larger batches in order.
    let budget = 48000000;
    for (const file of input.files) {
      if (file.size > budget) break;
      budget -= file.size;
      fileBytes(file).catch(() => {});
    }
    $("bulkSelection").hidden = !input.files.length;
    $("fileSummary").textContent =
      input.files.length === 1
        ? input.files[0].name
        : input.files.length + " files selected";
    if (!task) {
      release();
      $("transferResults").hidden = true;
    }
  };
  // Read the central directory first. Bound inflation per pass even on
  // phones and ignore macOS metadata, directories and non-GPX files.
  function* zipTracks(bytes) {
    const names = new Set();
    let group = [],
      size = 0;
    const groups = [];
    function inspect(info) {
      const { name, originalSize, compression } = info;
      if (!/\.gpx$/i.test(name) || /(^|\/)(__MACOSX\/|\._)/.test(name))
        return false;
      if (originalSize > limit || (!compression && info.size > limit)) {
        report(name, "Over 12 MB.");
        return false;
      }
      if (!originalSize || ![0, 8].includes(compression) || names.has(name)) {
        report(name, "Empty, unsupported or duplicate archive entry.");
        return false;
      }
      if (size + originalSize > 24000000) {
        groups.push(group);
        group = [];
        size = 0;
      }
      names.add(name);
      group.push(name);
      size += originalSize;
      return false;
    }
    fflate.unzipSync(bytes, { filter: inspect });
    if (group.length) groups.push(group);
    if (!groups.length) throw Error("No usable GPX files in this ZIP.");
    for (const names of groups) {
      const wanted = new Set(names);
      const files = fflate.unzipSync(bytes, {
        filter: (info) => wanted.delete(info.name),
      });
      for (const name of names) yield [name.split(/[\\/]/).pop(), files[name]];
    }
  }
  async function importBytes(file, run) {
    try {
      return await fileBytes(file);
    } catch (error) {
      if (navigator.onLine) throw error;
      check(run);
      status.textContent =
        "Waiting for a connection to read " +
        file.name +
        ". Keep this tab open.";
      await new Promise((resolve) => {
        const finish = () => {
          window.removeEventListener("online", finish);
          run.controller.signal.removeEventListener("abort", finish);
          resolve();
        };
        window.addEventListener("online", finish);
        run.controller.signal.addEventListener("abort", finish);
      });
      check(run);
      return fileBytes(file);
    }
  }
  $("bulkImport").onclick = async () => {
    const files = Array.from(input.files);
    if (!files.length) return;
    const run = start("Preparing your trails…", files.length);
    if (!run) return;
    const keys = new Set();
    let duplicate = 0;
    async function queue(name, bytes) {
      check(run);
      status.textContent = "Reading " + name;
      try {
        if (!bytes?.byteLength || bytes.byteLength > limit)
          throw Error("Choose a GPX under 12 MB.");
        readTrack(bytes);
        const key = await enqueue(
          "trail/form",
          {
            name: Array.from(clean(name)).slice(0, 100).join(""),
            description:
              "Imported GPX\nSegment 1 • Unknown\nDifficulty unknown • Clearance unknown\nDrivetrain: Unknown\nAccess: unverified • date unknown",
            public: "false",
            gpx: {
              bytes: bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength,
              ),
              name,
              type: "application/gpx+xml",
            },
          },
          true,
        );
        if (key) {
          if (keys.has(key)) duplicate++;
          keys.add(key);
        }
      } catch (error) {
        if (task === run) report(name, error.message);
      }
    }
    try {
      for (const [index, file] of files.entries()) {
        check(run);
        try {
          const archive = /\.zip$/i.test(file.name);
          if (!archive && !/\.gpx$/i.test(file.name))
            throw Error("Choose a GPX or ZIP file.");
          if (file.size > (archive ? 256000000 : limit))
            throw Error(
              archive
                ? "Split archives larger than 256 MB."
                : "Choose a GPX under 12 MB.",
            );
          const bytes = new Uint8Array(await importBytes(file, run));
          check(run);
          if (archive) {
            for (const [name, data] of zipTracks(bytes))
              await queue(name, data);
          } else await queue(file.name, bytes);
        } catch (error) {
          check(run);
          report(file.name, error.message);
        }
        progress.value = index + 1;
      }
    } catch {
      if (task !== run) return;
    }
    if (task !== run || state.actor !== run.actor) return;
    try {
      $("stopTransfer").hidden = true;
      if (!keys.size) {
        status.textContent = run.controller.signal.aborted
          ? "Import stopped."
          : "No trails imported. Check the files below.";
        return;
      }
      status.textContent = "Syncing " + keys.size + " trails…";
      progress.removeAttribute("value");
      if (navigator.onLine) await drain(keys);
      const jobs = await pendingJobs(run.actor);
      if (task !== run || state.actor !== run.actor) return;
      const pending = jobs.filter((j) => keys.has(j.key)).length;
      renderUploads(jobs);
      status.textContent =
        (run.controller.signal.aborted ? "Stopped. " : "") +
        (keys.size - pending) +
        " imported · " +
        pending +
        " pending" +
        (duplicate ? " · " + duplicate + " duplicates skipped" : "") +
        (pending ? ". Check User profile to retry." : ".");
      clearFiles();
    } catch {
      if (task === run)
        status.textContent =
          "Check User profile for pending uploads before importing again.";
    } finally {
      done(run);
    }
  };
  return { close, reset, summary };
}
