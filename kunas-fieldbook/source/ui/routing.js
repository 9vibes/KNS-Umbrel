"use strict";
function setupRouting() {
  let actor = "",
    prefs = {},
    status,
    poll,
    token = 0,
    loading = 0;
  let drawing = "free",
    legs = [],
    serial = 0,
    pending = false,
    drawError = "";
  let navigation = null,
    prepared = null,
    choice = 0;
  const key = () => "ts-routing-" + actor;
  const stored = () => "ts-turns-" + actor;
  const active = () => prefs.enabled && !shared;
  const sizes = (n) =>
    n >= 2 ** 30
      ? (n / 2 ** 30).toFixed(1) + " GB"
      : n >= 2 ** 20
        ? (n / 2 ** 20).toFixed(1) + " MB"
        : Math.ceil(n / 1024) + " KB";
  const minutes = (s) =>
    s >= 3600
      ? Math.floor(s / 3600) + " h " + Math.floor((s / 60) % 60) + " min"
      : Math.max(1, Math.round(s / 60)) + " min";
  const coords = (p) => [p[0], p[1]];
  const message = (id, text) => ($(id).textContent = text);
  // Use one short-lived worker per operation. No data is sent through a
  // server proxy. The application document keeps its same-origin policy.
  const workers = new Set();
  let generation = 0,
    probe = 0;
  function cancelWorkers() {
    generation++;
    probe++;
    for (const cancel of workers) cancel();
    $("testValhalla").disabled = false;
  }
  function remote(server, body) {
    return new Promise((resolve, reject) => {
      const test = body.action === "status";
      if (!actor || shared || !server) throw Error("Sign in to use routing.");
      if (workers.size >= 4)
        throw Error("Routing is busy. Try again in a moment.");
      let worker;
      try {
        worker = new Worker("/ui/valhalla.js");
      } catch {
        throw Error("This browser could not start public routing.");
      }
      function done(error, value) {
        clearTimeout(timer);
        worker.terminate();
        workers.delete(cancel);
        if (error) reject(Error(error));
        else resolve(value);
      }
      const cancel = () => done("Routing server changed.");
      const timer = setTimeout(
        () => done("Valhalla took too long. Try again later."),
        test ? 10000 : 20000,
      );
      workers.add(cancel);
      worker.onerror = () =>
        done("Couldn’t start public routing. Reload TrailSpotr.");
      worker.onmessage = ({ data }) => done(data.error, data.value);
      worker.postMessage({ server, body });
    });
  }
  function resultNote(value, error = false) {
    $("valhallaMessage").classList.toggle("problem", error);
    message("valhallaMessage", value);
  }
  function providerInfo() {
    const url = prefs.server;
    message(
      "routeProviderInfo",
      (url
        ? (active() ? "Using " : "Selected server · ") + url
        : $("routeProvider").value === "public"
          ? "Choose Use server to route only through public Valhalla. No local fallback."
          : "Umbrel calculates routes locally. Geofabrik sees the region you download and your server’s IP address.") +
        (navWatch !== null ? " End navigation to change servers." : ""),
    );
  }
  function providerForm() {
    const editable = navWatch === null;
    $("routeProvider").disabled = !editable;
    $("routeProvider").value = prefs.server ? "public" : "local";
    $("valhallaURL").value = prefs.server || "";
    $("valhallaURL").disabled = !editable;
    showProvider();
  }
  function showProvider() {
    const open = $("routeProvider").value === "public";
    $("valhallaForm").hidden = !open;
    $("umbrelRegions").hidden = open && !status?.task;
    providerInfo();
    draftChanged();
  }
  function draftChanged() {
    probe++;
    $("testValhalla").disabled = false;
    resultNote("");
    const saved = Boolean(
      prefs.server &&
      publicValhalla.base($("valhallaURL").value) === prefs.server,
    );
    $("useValhalla").disabled = navWatch !== null || (saved && active());
    message("useValhalla", saved && active() ? "In use" : "Use server");
    $("publicEstimates").hidden = !saved;
    $("remoteTimes").checked = Boolean(prefs.publicTimes);
  }
  function switchServer(url) {
    if (navWatch !== null) return;
    cancelWorkers();
    cancelDraw();
    if (url !== prefs.server) {
      forget();
      prefs.publicTimes = false;
      prefs.server = url;
      estimates = new WeakMap();
      prepared = null;
      choice++;
    }
    if (url) prefs.enabled = true;
    drawing = active() ? prefs.how : "free";
    save();
    providerForm();
    if (!url) refresh();
  }
  $("routeProvider").onchange = () => {
    if ($("routeProvider").value === "local") switchServer("");
    else {
      // Prefill only; no coordinates leave the device until Use server.
      if (!$("valhallaURL").value.trim())
        $("valhallaURL").value = "https://valhalla1.openstreetmap.de";
      showProvider();
    }
  };
  $("valhallaURL").oninput = draftChanged;
  const readServer = () => {
    const url = publicValhalla.base($("valhallaURL").value);
    if (!url)
      resultNote(
        "Enter a public HTTPS base URL without keys, credentials or query parameters.",
        true,
      );
    return url;
  };
  $("testValhalla").onclick = async () => {
    const url = readServer();
    if (!url) return;
    const seq = ++probe;
    $("testValhalla").disabled = true;
    resultNote("Checking server status without GPS points…");
    try {
      const { version } = await remote(url, { action: "status" });
      if (seq === probe)
        resultNote(
          "Connected to Valhalla " + version + ". No GPS points sent.",
        );
    } catch (e) {
      if (seq === probe) resultNote(e.message, true);
    } finally {
      if (seq === probe) $("testValhalla").disabled = false;
    }
  };
  $("valhallaForm").onsubmit = (e) => {
    e.preventDefault();
    const url = readServer();
    if (!url || navWatch !== null) return;
    switchServer(url);
    resultNote("Public routing enabled on this device.");
  };
  $("remoteTimes").onchange = () => {
    if (!prefs.server) return;
    prefs.publicTimes = $("remoteTimes").checked;
    estimates = new WeakMap();
    save();
  };

  const send = async (body) => {
    const owner = actor,
      seq = generation;
    const directions = body?.action === "match" || body?.action === "route";
    const server = directions && prefs.server;
    try {
      const value =
        server
          ? await remote(server, body)
          : await request("routing", body ? "POST" : "GET", body);
      if (!owner || owner !== actor || (directions && seq !== generation))
        throw Error("Routing settings changed.");
      return value;
    } catch (e) {
      throw Error(
        e instanceof TypeError || e.name === "TimeoutError" || !e.message
          ? server
            ? "Public Valhalla is unavailable. Check the server or your connection."
            : "Reconnect to Umbrel to calculate a route."
          : e.message,
      );
    }
  };
  function account() {
    if (actor === state.actor) return;
    cancelWorkers();
    cancelDraw();
    forget();
    stop();
    prepared = null;
    $("valhallaURL").value = "";
    $("valhallaMessage").textContent = "";
    $("routeProviderInfo").textContent = "";
    status = null;
    timeView = null;
    estimates = new WeakMap();
    clearTimeout(poll);
    token++;
    loading = 0;
    actor = state.actor || "";
    prefs = {
      enabled: false,
      how: "free",
      auto: false,
      keep: true,
      pace: 10,
      speed: "auto",
      server: "",
      publicTimes: false,
    };
    $("regionList").replaceChildren();
    $("routingRegion").replaceChildren();
    message("routingUsage", "");
    if (!actor) return;
    try {
      Object.assign(prefs, JSON.parse(preference(key())));
    } catch {}
    if (prefs.server && publicValhalla.base(prefs.server) !== prefs.server) {
      prefs.enabled = false;
      prefs.server = "";
    }
    prefs.publicTimes = !!prefs.server && prefs.publicTimes === true;
    if (!speeds.includes(prefs.pace)) prefs.pace = 10;
    if (!["light", "fast", "auto"].includes(prefs.speed)) prefs.speed = "auto";
    updateOptions();
  }
  function save() {
    try {
      localStorage.setItem(key(), JSON.stringify(prefs));
    } catch {}
    updateOptions();
    if (selected?.course && navWatch === null) selection();
    if (surface === "plan" && mode === "draw") render();
    refreshTime();
  }
  function updateOptions() {
    $("useRouting").checked = prefs.enabled;
    $("defaultRoute").value = prefs.how;
    $("autoRoute").checked = prefs.auto;
    $("keepTurns").checked = prefs.keep;
    $("buildSpeed").value = prefs.speed;
    speedOptions();
    $("defaultRoute").disabled = $("autoRoute").disabled = !active();
  }
  const speeds = [3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50];
  function speedLabel(mph) {
    return $("units").value === "mi"
      ? mph + " mph"
      : Number((mph * 1.609344).toFixed(1)) + " km/h";
  }
  function speedOptions() {
    $("planningSpeed").replaceChildren(
      ...speeds.map((v) => new Option(speedLabel(v), v)),
    );
    $("planningSpeed").value = prefs.pace;
  }
  $("planningSpeed").onchange = () => {
    prefs.pace = Number($("planningSpeed").value);
    save();
  };
  $("buildSpeed").onchange = () => {
    prefs.speed = $("buildSpeed").value;
    save();
  };
  $("useRouting").onchange = () => {
    prefs.enabled = $("useRouting").checked;
    cancelWorkers();
    estimates = new WeakMap();
    cancelDraw();
    drawing = active() ? prefs.how : "free";
    if (!active()) {
      stop();
      prepared = null;
    }
    save();
    showProvider();
  };
  $("defaultRoute").onchange = () => {
    cancelDraw();
    prefs.how = drawing = $("defaultRoute").value;
    save();
  };
  $("autoRoute").onchange = () => {
    prefs.auto = $("autoRoute").checked;
    save();
  };
  $("keepTurns").onchange = () => {
    prefs.keep = $("keepTurns").checked;
    if (!prefs.keep) forget();
    save();
  };
  function openSettings() {
    $("openSettings").click();
    document.querySelector('[data-panel="routingPanel"]').click();
  }
  $("routeSettings").onclick = openSettings;
  function paint(s) {
    const select = $("routingRegion"),
      last = select.value;
    if (!select.options.length) {
      select.add(new Option("Choose a region…", ""));
      for (const area of ["United States", "Canada", "Countries"]) {
        const group = document.createElement("optgroup");
        group.label = area;
        for (const item of s.catalog
          .filter((x) => x.area === area)
          .sort((a, b) => a.name.localeCompare(b.name)))
          group.append(new Option(item.name, item.id));
        select.append(group);
      }
    }
    select.value = last;
    const label = (id) => s.catalog.find((x) => x.id === id)?.name || id;
    const list = $("regionList");
    list.replaceChildren();
    message(
      "routingUsage",
      sizes(s.size) + " used · " + sizes(s.free) + " free",
    );
    for (const row of s.items) {
      const entry = document.createElement("div"),
        box = document.createElement("div"),
        name = document.createElement("b"),
        note = document.createElement("small");
      name.textContent = label(row.id);
      note.textContent =
        sizes(row.bytes) +
        " source · " +
        new Date(row.date).toLocaleDateString();
      box.append(name, note);
      entry.append(box);
      for (const [text, op] of [
        ["Update", "install"],
        ["Remove", "remove"],
      ]) {
        const b = document.createElement("button");
        b.textContent = text;
        b.disabled = s.busy;
        b.onclick = () => manage(op, row.id);
        entry.append(b);
      }
      list.append(entry);
    }
    for (const opt of select.options)
      opt.disabled = s.items.some((item) => item.id === opt.value);
    if (select.selectedOptions[0]?.disabled) select.value = "";
    select.disabled = s.busy;
    select.onchange = () => {
      $("downloadRegion").disabled = s.busy || !select.value;
    };
    select.onchange();
    for (const opt of $("buildSpeed").options) {
      const n = s.threads?.[opt.value];
      opt.textContent =
        opt.value[0].toUpperCase() +
        opt.value.slice(1) +
        (n ? " · " + n + (n === 1 ? " thread" : " threads") : "");
    }
    const task = s.task;
    $("umbrelRegions").hidden = $("routeProvider").value === "public" && !task;
    $("regionTask").hidden = !task;
    if (task) {
      const meter = $("regionProgress");
      if (task.total && task.phase === "Downloading") {
        meter.max = task.total;
        meter.value = task.done;
      } else meter.removeAttribute("value");
      $("cancelRegion").disabled = task.phase === "Finishing";
      message(
        "routingStatus",
        task.phase +
          " · " +
          label(task.id) +
          (task.total && task.phase === "Downloading"
            ? " · " +
              sizes(task.done) +
              " / " +
              sizes(task.total) +
              (task.bytesPerSecond
                ? " · " + sizes(task.bytesPerSecond) + "/s"
                : "")
            : task.threads
              ? " · " +
                task.threads +
                (task.threads === 1 ? " thread" : " threads")
              : "") +
          " · You can close Settings.",
      );
    } else
      message(
        "routingStatus",
        s.busy
          ? "Another build is running."
          : s.message ||
              (s.items.length
                ? "Regions are ready."
                : "Download a region to start. Building the road network can take several minutes."),
      );
  }
  async function refresh() {
    // Only monitor an existing local region build in public mode.
    if (prefs.server && !status?.task) return;
    const current = ++token;
    clearTimeout(poll);
    if (!status) {
      message("routingStatus", "Checking storage…");
      $("downloadRegion").disabled = true;
    }
    try {
      const s = await send();
      if (current !== token) return;
      const changed = status?.version !== s.version;
      status = s;
      paint(s);
      if (changed && !prefs.server) {
        estimates = new WeakMap();
        refreshTime();
      }
      if (s.busy && $("settings").open && !$("routingPanel").hidden)
        poll = setTimeout(refresh, 1800);
    } catch (e) {
      if (current === token) message("routingStatus", e.message);
    }
  }
  async function manage(action, id) {
    if (loading || !status) return;
    const current = ++token;
    const version = status.version,
      name = status.catalog.find((o) => o.id === id)?.name;
    clearTimeout(poll);
    loading = current;
    try {
      if (action === "install") {
        message("routingStatus", "Checking download size…");
        const q = await send({ action: "quote", id });
        if (current !== token || !$("settings").open) return;
        if (q.unchanged) {
          message(
            "routingStatus",
            name + " is up to date. No download or rebuild needed.",
          );
          return;
        }
        if (
          !confirm(
            "Download " +
              name +
              " (" +
              sizes(q.bytes) +
              ") and rebuild your road network on Umbrel? Allow at least " +
              sizes(q.space) +
              " free. Building can use significant CPU and memory.",
          )
        ) {
          paint(status);
          return;
        }
      }
      if (
        action === "remove" &&
        !confirm(
          "Remove " +
            name +
            " routing data and rebuild remaining regions? Saved trails won’t change.",
        )
      )
        return;
      await send({ action, id, version, speed: prefs.speed });
      if (current !== token) return;
      if (action === "install" && !active() && !prefs.server) {
        prefs.enabled = true;
        save();
      }
      await refresh();
    } catch (e) {
      if (current === token) message("routingStatus", e.message);
    } finally {
      if (loading === current) loading = 0;
    }
  }
  $("downloadRegion").onclick = () =>
    manage("install", $("routingRegion").value);
  $("cancelRegion").onclick = () => manage("cancel", status?.task?.id);

  function cancelDraw() {
    serial++;
    pending = false;
    drawError = "";
  }
  function reset(d) {
    cancelDraw();
    legs = d?.legs || [];
    drawing = active() ? d?.drawing || prefs.how : "free";
  }
  function handles(ll) {
    if (!legs.length) return ll;
    const points = [];
    let start = 0;
    for (const l of legs) {
      points.push(...ll.slice(start, l.from + 1));
      start = l.end;
    }
    return points.concat(ll.slice(start));
  }
  function render() {
    const show = mode === "draw" && surface === "plan";
    $("drawRouting").hidden = !show;
    if (!show) return;
    for (const b of document.querySelectorAll("[data-drawmode]"))
      b.setAttribute("aria-pressed", String(b.dataset.drawmode === drawing));
    const seconds = legs.reduce((a, b) => a + b.seconds, 0);
    message(
      "drawRoutingInfo",
      pending
        ? "Finding a route…"
        : drawError ||
            (drawing === "free"
              ? "Draw anywhere"
              : drawing === "road"
                ? "Follow mapped roads"
                : "Prefer vehicle tracks · Check access") +
              (seconds ? " · " + minutes(seconds) + " routed" : ""),
    );
    $("finish").disabled = pending || parts[0].length < 2;
    $("undo").disabled = !parts[0].length;
  }
  for (const b of document.querySelectorAll("[data-drawmode]"))
    b.onclick = () => {
      if (b.dataset.drawmode !== "free" && !active()) {
        openSettings();
        return;
      }
      cancelDraw();
      drawing = b.dataset.drawmode;
      render();
      persist();
    };
  async function leg(from, to, how) {
    if (!active()) throw Error("Enable routing in Settings first.");
    const r = await send({
      action: "route",
      points: [coords(from), coords(to)],
      mode: how,
    });
    if (
      L.latLng(r.line[0]).distanceTo(from) > 90 ||
      L.latLng(r.line.at(-1)).distanceTo(to) > 90
    )
      throw Error("No nearby road. Move closer or use Freehand.");
    return r;
  }
  async function add(pt) {
    if (pending) return;
    const path = parts[0];
    drawError = "";
    if (!path.length || drawing === "free") {
      path.push(coords(pt));
      updateDraft();
      return;
    }
    const seq = ++serial,
      from = path.length - 1;
    pending = true;
    render();
    try {
      const result = await leg(path[from], pt, drawing);
      if (seq !== serial || surface !== "plan" || path !== parts[0]) return;
      if (from === 0) {
        result.origin = path[0];
        path[0] = result.line[0];
      }
      path.push(...result.line.slice(1));
      legs.push({
        from,
        end: path.length - 1,
        seconds: result.seconds,
        steps: result.steps,
        origin: result.origin,
      });
    } catch (e) {
      if (seq === serial) drawError = e.message;
    } finally {
      if (seq === serial) {
        pending = false;
        updateDraft();
      }
    }
  }
  function undo() {
    const waiting = pending;
    cancelDraw();
    if (waiting) return;
    const path = parts[0],
      tail = legs.at(-1);
    if (tail && tail.end === path.length - 1) {
      path.length = tail.from + 1;
      if (tail.origin) path[0] = tail.origin;
      legs.pop();
    } else path.pop();
  }
  // Only retain a small set of prepared directions in this account's tab.
  // An exact coordinate check prevents old turns after edits or reversal.
  function saved() {
    if (!prefs.keep) return [];
    try {
      return (JSON.parse(sessionStorage.getItem(stored())) || []).filter(
        (row) => (row.server || "") === prefs.server,
      );
    } catch {
      return [];
    }
  }
  function forget() {
    if (actor)
      try {
        sessionStorage.removeItem(stored());
      } catch {}
  }
  function cache(course, route) {
    if (!prefs.keep || !actor) return false;
    const key = signature(course);
    if (!key) return false;
    try {
      const row = {
        key,
        server: prefs.server,
        steps: route.steps,
        seconds: route.seconds,
      };
      sessionStorage.setItem(
        stored(),
        JSON.stringify(
          [row, ...saved().filter((r) => r.key !== key)].slice(0, 6),
        ),
      );
      return true;
    } catch {
      return false;
    }
  }
  function signature(course) {
    if (course.ordered.length !== 1 || course.ordered[0].length > 24000)
      return "";
    return course.ordered[0]
      .map((p) => Math.round(p[0] * 1e6) + "," + Math.round(p[1] * 1e6))
      .join(";");
  }
  function rememberDraft() {
    if (
      !legs.length ||
      legs[0].from ||
      legs.at(-1).end !== parts[0].length - 1 ||
      legs.some((v, i) => i && v.from !== legs[i - 1].end)
    )
      return;
    const course = profile(parts, false),
      steps = [];
    for (const l of legs)
      for (const m of l.steps) {
        if (m.i + l.from === l.end && l.end !== parts[0].length - 1) continue;
        steps.push({ ...m, i: m.i + l.from });
      }
    cache(course, {
      steps: distances(parts[0], steps),
      seconds: legs.reduce((n, v) => n + v.seconds, 0),
    });
  }
  function distances(line, steps) {
    const at = [0];
    for (let i = 1; i < line.length; i++)
      at.push(at[i - 1] + L.latLng(line[i - 1]).distanceTo(line[i]));
    return steps.map(({ i, text, seconds }) => ({ at: at[i], text, seconds }));
  }
  function selection() {
    const course = selected.course,
      seq = ++choice;
    $("routeChoices").hidden = !active() || !course.total;
    $("toTrailhead").disabled = false;
    $("turnPreview").hidden = true;
    $("turnList").replaceChildren();
    $("turnPreview").open = false;
    message("routeInfo", "");
    prepared = null;
    if ($("routeChoices").hidden) return;
    const key = signature(course),
      cached = key && saved().find((r) => r.key === key);
    if (cached) display(cached, true);
    $("prepTurns").disabled = false;
    message("prepTurns", cached ? "Refresh turns" : "Get directions");
    $("prepTurns").onclick = () => prepare(course, seq);
  }
  function display(route, retained) {
    prepared = { ...route, course: selected.course };
    refreshTime();
    message(
      "routeInfo",
      minutes(route.seconds) +
        " estimated" +
        (retained ? " · Saved in this tab" : " · Live directions"),
    );
    $("turnList").replaceChildren(
      ...route.steps.map((step) => {
        const item = document.createElement("li");
        item.textContent = shortDistance(step.at) + " · " + step.text;
        return item;
      }),
    );
    $("turnPreview").hidden = false;
  }
  // Keep the original line. Reject shortcuts or a match to a different road
  // by comparing positions along both paths, not just their two endpoints.
  function along(course, distance) {
    const list = course.legs;
    let a = 0,
      b = list.length - 1;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (list[mid].start + list[mid].length < distance) a = mid + 1;
      else b = mid;
    }
    const leg = list[a],
      f = Math.min(1, Math.max(0, (distance - leg.start) / leg.length));
    return [
      leg.a.lat + f * (leg.b.lat - leg.a.lat),
      leg.a.lng + f * deltaLon(leg.b.lng - leg.a.lng),
    ];
  }
  async function match(course) {
    if (course.ordered.length !== 1 || course.total > 99000)
      throw Error(
        "Use track guidance for multi-segment trails or trails over 99 km.",
      );
    return matchPart(course, 0, course.total);
  }
  async function matchPart(course, start, length) {
    const n = Math.min(999, Math.max(2, Math.ceil(length / 45)));
    const points = Array.from({ length: n + 1 }, (_, i) =>
      along(course, start + (length * i) / n),
    );
    const data = await send({
      action: "match",
      mode: prefs.how === "track" ? "track" : "road",
      points,
    });
    const alt = profile([data.line], false);
    if (
      !alt.total ||
      Math.abs(alt.total - length) > Math.max(40, length * 0.05) ||
      points.some(
        (p, i) => L.latLng(p).distanceTo(along(alt, (alt.total * i) / n)) > 40,
      )
    )
      throw Error(
        "Road directions diverge from this GPX. Follow its original line.",
      );
    const steps = distances(data.line, data.steps).map((m) => ({
      ...m,
      at: (m.at * length) / alt.total,
    }));
    return { steps, seconds: data.seconds };
  }
  // Keep estimates in memory only. The GPX and its recorded duration are
  // never changed. Separate segments do not include the gaps between them.
  let timeView = null,
    estimates = new WeakMap();
  function hideTime(id) {
    if (timeView?.id === id) timeView = null;
  }
  function showTime(id, seconds, course) {
    timeView = { id, seconds, course };
    refreshTime();
  }
  async function estimate(course, owner, mode, seq) {
    // Bound automatic work per view and validate every piece with the same
    // shape checks as turn guidance. Never present a partial match as a total.
    if (course.ordered.length > 8 || course.total > 200000) return null;
    let seconds = 0,
      requests = 0;
    for (const line of course.ordered) {
      const part =
        course.ordered.length === 1 ? course : profile([line], false);
      const count = Math.ceil(part.total / 25000);
      if (requests + count > 8) return null;
      const length = part.total / count;
      for (let i = 0; i < count; i++) {
        // Space out automatic requests to a shared service and check consent
        // again after the pause, before sending any more points.
        if (requests && prefs.server)
          await new Promise((resolve) => setTimeout(resolve, 1000));
        if (
          !active() ||
          actor !== owner ||
          seq !== generation ||
          (prefs.server && !prefs.publicTimes) ||
          prefs.how !== mode ||
          timeView?.course?.ordered !== course.ordered
        )
          return null;
        const result = await matchPart(part, i * length, length);
        if (!(result.seconds > 0)) return null;
        seconds += result.seconds;
        requests++;
      }
    }
    return seconds;
  }
  function refreshTime() {
    if (!timeView) return;
    const view = timeView,
      { id, seconds, course } = view;
    const source = $(id + "Source");
    const renderTime = (duration, label, note) => {
      if (timeView !== view) return;
      message(id + "Label", label ? "Est. time" : "Total time");
      message(id, trailView.elapsed(duration));
      $(id).title = note;
      source.hidden = !label;
      source.textContent = label || "";
      source.title = note;
      source.setAttribute("aria-label", note + " · Routing settings");
      source.onclick = openSettings;
    };
    if (seconds > 0 || !course?.total || !actor || shared) {
      renderTime(
        seconds,
        "",
        seconds > 0 ? "Recorded time across all segments" : "No recorded time",
      );
      return;
    }
    const pace = speedLabel(prefs.pace);
    const fallback = () =>
      renderTime(
        Math.max(
          60,
          Math.round((course.total / (prefs.pace * 1609.344)) * 60) * 60,
        ),
        pace + " avg",
        "Estimated driving time at " +
          pace +
          " without stops. Adjust planning speed in Routing.",
      );
    const matched = (s) =>
      renderTime(
        Math.max(60, Math.round(s / 60) * 60),
        "Valhalla",
        "Estimated driving time on matching roads, excluding stops.",
      );
    if (!active()) return fallback();
    const key = signature(course);
    const route =
      prepared?.course === course
        ? prepared
        : key && saved().find((r) => r.key === key);
    if (route?.seconds > 0) return matched(route.seconds);
    fallback();
    if (
      navigator.onLine === false ||
      (prefs.server ? !prefs.publicTimes : status?.items.length === 0)
    )
      return;
    let entry = estimates.get(course.ordered);
    if (!entry || entry.mode !== prefs.how || entry.until < Date.now()) {
      entry = {
        mode: prefs.how,
        until: Date.now() + 60000,
        promise: estimate(course, actor, prefs.how, generation).catch(
          () => null,
        ),
      };
      estimates.set(course.ordered, entry);
    }
    entry.promise.then((duration) => {
      if (
        duration > 0 &&
        timeView === view &&
        active() &&
        entry === estimates.get(course.ordered) &&
        entry.mode === prefs.how &&
        prepared?.course !== course
      ) {
        matched(duration);
      }
    });
  }

  async function prepare(course, seq) {
    $("prepTurns").disabled = true;
    message("routeInfo", "Checking this track against mapped roads…");
    try {
      const result = await match(course);
      if (seq !== choice || selected?.course !== course) return;
      display(result, cache(course, result));
      message("prepTurns", "Refresh turns");
      if (navigation?.course === course) navigation.turns = result;
    } catch (e) {
      if (seq === choice) message("routeInfo", e.message);
    } finally {
      if (seq === choice) $("prepTurns").disabled = false;
    }
  }
  $("toTrailhead").onclick = () => navigate(true);
  function stop() {
    ++choice;
    navigation?.overlay?.remove();
    navigation = null;
    $("cueBox").hidden = true;
    message("turnCue", "");
    message("turnEta", "");
  }
  function cue(text, note = "") {
    $("cueBox").hidden = false;
    message("turnCue", text);
    message("turnEta", note);
  }
  function begin(head) {
    if (!active()) return;
    message("notice", "Keep screen awake · Check access and conditions");
    const course = selected.course;
    const nav = (navigation = {
      course,
      head,
      turns: prepared?.course === course ? prepared : null,
      until: 0,
      misses: 0,
    });
    if (head) {
      cue("Drive to start", "Waiting for GPS…");
      return;
    }
    if (nav.turns) {
      cue("Directions ready", minutes(nav.turns.seconds) + " estimated");
      return;
    }
    cue("Checking for turns…", "Following the original track");
    match(course)
      .then((result) => {
        if (navigation !== nav) return;
        nav.turns = result;
        cache(course, result);
        if (!nav.detour && !nav.wait)
          cue("Directions ready", minutes(result.seconds) + " estimated");
      })
      .catch(() => {
        if (navigation === nav && !nav.detour)
          cue("Follow the original track", "No matching road directions");
      });
  }
  function guidance(route, course, at, title) {
    const next = route.steps.find((m) => m.at > at + 6) || route.steps.at(-1);
    if (!next) return;
    let remaining = 0;
    for (const [i, m] of route.steps.entries()) {
      const end = route.steps[i + 1]?.at ?? course.total;
      if (end > at)
        remaining +=
          (m.seconds * (end - Math.max(at, m.at))) / Math.max(1, end - m.at);
    }
    const eta = new Date(Date.now() + 1000 * remaining).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
    cue(
      shortDistance(Math.max(0, next.at - at)) + " · " + next.text,
      title + " · " + minutes(remaining) + " · ETA " + eta,
    );
  }
  async function connect(nav, at, destination) {
    nav.wait = true;
    nav.until = Date.now() + 30000;
    cue(
      nav.head
        ? "Finding a route to the start…"
        : "Calculating a return route…",
    );
    try {
      const result = await leg(
        at,
        destination,
        nav.head ? "road" : prefs.how === "track" ? "track" : "road",
      );
      if (navigation !== nav || (!nav.head && (!prefs.auto || !nav.misses)))
        return;
      nav.overlay?.remove();
      nav.overlay = L.polyline(result.line, {
        weight: 5,
        color: "#008b7b",
        dashArray: "12 6",
        interactive: false,
      }).addTo(guideLayer);
      nav.detour = {
        course: profile([result.line], false),
        steps: distances(result.line, result.steps),
        seconds: result.seconds,
      };
      nav.destination = destination;
      nav.misses = 0;
      guidance(
        nav.detour,
        nav.detour.course,
        0,
        nav.head ? "To start" : "Rejoin trail",
      );
    } catch (e) {
      if (navigation === nav) {
        nav.error = e.message;
        cue(
          nav.head ? "No route to start" : "Follow the original track",
          e.message,
        );
      }
    } finally {
      nav.wait = false;
    }
  }
  function fix(at, near, off, end) {
    const nav = navigation;
    if (!nav) return;
    const point = L.latLng(at),
      start = nav.course.ordered[0][0];
    if (nav.head && point.distanceTo(start) < 30) {
      nav.overlay?.remove();
      nav.detour = null;
      nav.head = false;
      nav.misses = 0;
      cue("At the trailhead", "Follow the original track");
      begin(false);
      return;
    }
    if (nav.head && !nav.detour) {
      message("navLeft", "To trailhead");
      message("navGap", shortDistance(point.distanceTo(start)) + " direct");
      $("progressBox").classList.remove("off");
      $("progressBar").style.width = "0%";
      message(
        "readout",
        "Drive to start · " +
          shortDistance(point.distanceTo(start)) +
          " straight line",
      );
      if (!nav.wait && Date.now() >= nav.until) connect(nav, at, start);
      return;
    }
    if (nav.detour) {
      if (!nav.head && !off) {
        nav.overlay?.remove();
        nav.detour = null;
      } else {
        const d = nav.detour,
          snap = nearest(d.course, point, d.last);
        if (!snap) return;
        const left = d.course.total - snap.along;
        $("progressBox").classList.toggle("off", snap.gap > 45);
        $("progressBar").style.width =
          (100 * snap.along) / d.course.total + "%";
        message("navLeft", shortDistance(left) + " left");
        message("navGap", shortDistance(snap.gap) + " from route");
        message(
          "readout",
          nav.head ? "Drive to trailhead" : "Return to the original trail",
        );
        if (snap.gap > 45) {
          if (!nav.wait)
            cue(
              "Off route",
              prefs.auto ? "Waiting for a new route" : "Check your position",
            );
          if (
            prefs.auto &&
            !nav.wait &&
            ++nav.misses >= 3 &&
            Date.now() > nav.until
          )
            connect(nav, at, nav.destination);
        } else {
          d.last = snap.along;
          nav.misses = 0;
          if (left < 20)
            cue(
              "End of mapped route",
              shortDistance(point.distanceTo(nav.destination)) +
                " to your destination",
            );
          else
            guidance(
              d,
              d.course,
              snap.along,
              nav.head ? "To start" : "Rejoin trail",
            );
        }
        return;
      }
    }
    if (off) {
      if (!nav.wait) cue("Off trail", nav.error || "Check your position");
      if (
        prefs.auto &&
        !nav.wait &&
        ++nav.misses >= 3 &&
        Date.now() >= nav.until &&
        !nav.detour &&
        nav.course.ordered.length === 1
      )
        connect(
          nav,
          at,
          along(nav.course, Math.min(nav.course.total, near.along + 150)),
        );
    } else {
      nav.misses = 0;
      nav.error = "";
      if (end) cue("Near the end of the trail");
      else if (nav.turns)
        guidance(nav.turns, nav.course, near.along, "On trail");
      else cue("Follow the original track", "Track guidance");
    }
  }
  return {
    weak: () => {
      if (navigation)
        cue("Weak GPS signal", "Waiting for a better location fix…");
    },
    onConnector: () => Boolean(navigation?.head || navigation?.detour),
    refresh() {
      providerForm();
      return refresh();
    },
    showTime,
    hideTime,
    units() {
      speedOptions();
      refreshTime();
    },
    account,
    reset,
    handles,
    cancelDraw,
    undo,
    add,
    leg,
    render,
    draft: () => ({ drawing, legs }),
    rememberDraft,
    selection,
    stop,
    begin,
    fix,
    forget() {
      cancelWorkers();
      forget();
    },
  };
}
