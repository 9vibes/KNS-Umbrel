"use strict";

// Keep the original XML nodes for every unchanged vertex. Reordering or
// replacing arrays of latitude/longitude alone would lose GPX extensions,
// recorded times, elevation and, in multi-track files, segment boundaries.
function editableTrack(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (
    doc.querySelector("parsererror") ||
    doc.documentElement.localName !== "gpx"
  )
    throw Error("This GPX can't be edited safely.");
  const lines = [];
  for (const parent of doc.querySelectorAll("trkseg,rte")) {
    const tag = parent.localName === "rte" ? "rtept" : "trkpt";
    const line = [];
    for (const node of parent.children) {
      if (node.localName !== tag) continue;
      const p = [
        Number(node.getAttribute("lat")),
        Number(node.getAttribute("lon")),
      ];
      if (
        !node.hasAttribute("lat") ||
        !node.hasAttribute("lon") ||
        !(Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)
      )
        throw Error("Invalid GPX coordinate. Check the original file.");
      p.node = node;
      line.push(p);
    }
    if (line.length >= 2) lines.push(line);
  }
  if (!lines.length) throw Error("No editable track in this GPX.");
  function serialize(next, skip) {
    const out = doc.cloneNode(true);
    const sets = [...out.querySelectorAll("trkseg,rte")].filter(
      (s) => s.querySelectorAll("trkpt,rtept").length >= 2,
    );
    if (sets.length !== next.length)
      throw Error("Unexpected GPX structure. The trail was kept.");
    next.forEach((line, k) => {
      const parent = sets[k],
        tag = parent.localName === "rte" ? "rtept" : "trkpt";
      const nodes = [...parent.children].filter((n) => n.localName === tag);
      const buffer = out.createDocumentFragment();
      for (const p of line) {
        const node = p.node
          ? out.importNode(p.node, true)
          : out.createElementNS(parent.namespaceURI, tag);
        if (
          !p.node ||
          +node.getAttribute("lat") !== p[0] ||
          +node.getAttribute("lon") !== p[1]
        ) {
          node.setAttribute("lat", p[0].toFixed(7));
          node.setAttribute("lon", p[1].toFixed(7));
          // Recorded heights belong to the original location.
          for (const child of [...node.children])
            if (child.localName === "ele") child.remove();
        }
        if (!p.node && p.time) {
          const t = out.createElementNS(parent.namespaceURI, "time");
          t.textContent = p.time;
          node.append(t);
        }
        buffer.append(node);
      }
      parent.insertBefore(buffer, nodes[0]);
      for (const node of nodes) node.remove();
    });
    // Skip references are keyed by the previous file name. Omit hidden
    // originals so edited/deleted GPX pins cannot return after a line change.
    [...out.querySelectorAll("wpt")].forEach((n, i) => {
      if (skip.has(i)) n.remove();
    });
    return new File(
      [new XMLSerializer().serializeToString(out)],
      "edited.gpx",
      { type: "application/gpx+xml" },
    );
  }
  return { lines, serialize };
}
function setupPlanEdit() {
  const pane = $("reviseTools");
  pane.innerHTML = `
 <div class="editTabs" role="group" aria-label="Edit trail">
   <button data-revise="line">Route</button><button data-revise="info">Details</button><button data-revise="pins">Waypoints</button>
 </div>
 <div id="lineTab">
   <div class="editStrip"><select id="editSegment" aria-label="Edit segment"></select>
   <button id="vertexUndo" aria-label="Undo line change" title="Undo"><svg viewBox="0 0 24 24"><path d="M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2"/></svg></button>
   <button id="vertexRedo" aria-label="Redo line change" title="Redo"><svg viewBox="0 0 24 24"><path d="m15 5 6 6-6 6m6-6H9a6 6 0 0 0-6 6v2"/></svg></button></div>
   <div class="editModes" role="group" aria-label="Line tools">
     <button data-vertex="move">Move</button><button data-vertex="insert">Insert</button><button data-vertex="extend">Extend</button><button id="vertexRemove">Delete</button>
   </div>
   <label id="extendType" hidden>Extend by <select id="extendMode"><option value="free">Freehand</option><option value="road">Road</option><option value="track">Off-road</option></select></label>
   <div id="vertexHint"></div>
 </div>
 <div id="infoTab" hidden>
   <label>Trail name<input id="editName" maxlength="100" required/></label>
   <button id="editCover"><span>Change cover</span><span aria-hidden="true">›</span></button>
   <div class="editFields">
    <label>Difficulty (1–10)<input id="editDifficulty" type="number" inputmode="numeric" min="1" max="10" placeholder="Unrated"/></label>
    <label>Drivetrain<select id="editDrive"></select></label>
    <label>Surface<select id="editSurface"></select></label>
    <label>Clearance (in)<input id="editClearance" type="number" min="0" step="0.1" placeholder="Unknown"/></label>
   </div>
   <label>Trail notes<textarea id="editNotes" rows="2" placeholder="Conditions and access"></textarea></label>
   <button id="saveOriginal" class="link">Download current GPX</button>
 </div>
 <div id="pinsTab" hidden>
  <button id="editAddPin">＋ Add waypoint or photo</button>
  <div id="editPinList"></div>
 </div>
 <p id="editHint" aria-live="polite"></p>
 <div class="editFoot"><button id="editCancel">Cancel</button><button id="editSave" class="primary">Save changes</button></div>`;
  const tabs = { line: $("lineTab"), info: $("infoTab"), pins: $("pinsTab") };
  for (const [dest, src] of [
    ["editSurface", "surface"],
    ["editDrive", "drive"],
  ])
    $(dest).replaceChildren(
      ...[...$(src).options].map((o) => o.cloneNode(true)),
    );
  let ctx = null,
    opening = 0;
  const text = (id, s) => ($(id).textContent = s);
  const fields = [
    "editName",
    "editDifficulty",
    "editDrive",
    "editSurface",
    "editClearance",
    "editNotes",
  ];
  const values = () => fields.map((id) => $(id).value.trim());
  const changed = () =>
    ctx && (ctx.undo.length || JSON.stringify(values()) !== ctx.before);
  const sources = (r) =>
    (state.skipped || [])
      .filter((v) => v.trail === r.id && v.source.startsWith(r.gpx + ":"))
      .map((v) => v.source)
      .sort();
  function canLeave() {
    return (
      !ctx ||
      (!ctx.saving &&
        (!changed() ||
          confirm(
            "Discard unsaved route and detail changes? Waypoints and covers you saved will stay.",
          )))
    );
  }
  function close() {
    opening++;
    ctx = null;
    pane.hidden = true;
    $("editPinList").replaceChildren();
    $("editCover").querySelector("img")?.remove();
    for (const id of fields) $(id).value = "";
    world?.off("moveend", showHandles);
    world?.getContainer().classList.remove("lineEditing");
    $("sheet").classList.remove("revise");
  }
  window.addEventListener("beforeunload", (e) => {
    if (changed()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  function renderChoices() {
    const list = $("pickResults");
    list.replaceChildren();
    const q = $("pickSearch").value.trim().toLowerCase();
    for (const r of trails()) {
      if (!r.gpx || !r.name.toLowerCase().includes(q)) continue;
      const button = document.createElement("button"),
        name = document.createElement("span"),
        type = document.createElement("small");
      name.textContent = r.name;
      const meta = activity(r);
      type.textContent = meta.drawn
        ? "Drawn"
        : meta.promoted
          ? "From drive"
          : "GPX";
      button.append(name, type);
      button.onclick = () => {
        $("savedPicker").close();
        open(r);
      };
      list.append(button);
    }
    if (!list.childElementCount) list.textContent = "No matching trails.";
  }
  $("pickSaved").onclick = () => {
    $("pickSearch").value = "";
    renderChoices();
    $("savedPicker").showModal();
  };
  $("pickSearch").oninput = renderChoices;
  $("closePicker").onclick = () => $("savedPicker").close();
  async function open(r) {
    if (!state.actor || shared || ctx || !r) return;
    const token = ++opening,
      actor = state.actor,
      origin = surface;
    function live() {
      return token === opening && actor === state.actor && origin === surface;
    }
    function fail(message) {
      if (live())
        origin === "trailPage"
          ? trailView.notice(message)
          : text("notice", message);
    }
    try {
      const pending = await pendingJobs(actor);
      if (
        pending.some(
          (j) => j.fields.kind === "trailEdit" && j.fields.trail === r.id,
        )
      )
        return fail(
          "This trail has pending edits. Sync from your profile before editing it again.",
        );
      const parsed = await routeGps(r);
      if (!parsed.original)
        throw Error("Can't open the GPX. Reconnect to Umbrel and try again.");
      const track = editableTrack(await parsed.original.text());
      if (!live()) return;
      const info = trailText(r.description).split(/\r?\n/);
      const source = /^(Drawn route|Recorded GPS|From drive|Imported GPX)/.test(
        info[0],
      )
        ? info.shift()
        : null;
      const notes = [],
        meta = {};
      for (const row of info) {
        const seg = row.match(
          /^Segment (\d+) • (Sand|Rock|Mud|Gravel|Mixed|Unknown)$/,
        );
        const grade = row.match(
          /^Difficulty (\d+\/10|unknown) • Clearance (unknown|[\d.]+ in)$/,
        );
        const drivetrain = row.match(/^Drivetrain: (Unknown|4WD|AWD|2WD)$/);
        if (seg) {
          meta.seg = seg[1];
          meta.road = seg[2];
        } else if (grade) {
          meta.score = parseInt(grade[1]) || "";
          meta.clear = grade[2].split(" ")[0];
        } else if (drivetrain) meta.drive = drivetrain[1];
        else notes.push(row);
      }
      $("editName").value = r.name;
      $("editDifficulty").value = meta.score || "";
      $("editClearance").value =
        meta.clear === "unknown" ? "" : meta.clear || "";
      $("editDrive").value = meta.drive || "Unknown";
      $("editSurface").value = meta.road || "Unknown";
      $("editNotes").value = notes.join("\n");
      const orig = JSON.stringify(values());
      ctx = {
        actor,
        r,
        base: r,
        source,
        seg: meta.seg || 1,
        before: orig,
        raw: parsed,
        track,
        lines: track.lines,
        index: 0,
        original: parsed.original,
        undo: [],
        redo: [],
        tab: "line",
        tool: "move",
        chosen: null,
        saving: false,
      };
      switchScreen(recordedDrive(r) ? "drives" : "planner", "revise");
      openWorld(true);
    } catch (e) {
      if (ctx && surface === "revise") {
        close();
        showPage("planner");
        text("notice", e.message);
      } else fail(e.message);
    }
  }
  function render() {
    if (!ctx) return;
    $("sheet").classList.add("revise");
    const drive = recordedDrive(ctx.r);
    text("eyebrow", drive ? "Edit drive" : "Plan · Edit trail");
    pane.querySelector('[data-revise="line"]').hidden = drive;
    pane.querySelector(".editTabs").style.gridTemplateColumns = drive
      ? "1fr 1fr"
      : "";
    text("atlasTitle", ctx.r.name);
    pane.hidden = false;
    mapTools.fold(false);
    world.on("moveend", showHandles);
    ctx.dots = L.layerGroup().addTo(editLayer);
    ctx.handles = L.layerGroup().addTo(editLayer);
    $("editSegment").replaceChildren(
      ...ctx.lines.map((s, i) => new Option("Segment " + (i + 1), i)),
    );
    ctx.lines.waypoints = ctx.raw.waypoints;
    setTab(drive ? "info" : "line");
    refresh();
    fit();
  }
  function fit() {
    if (!ctx) return;
    const layer = ctx.path;
    if (!layer) return;
    const side = innerWidth > 920 || (innerWidth >= 480 && innerHeight <= 540),
      size = world.getSize();
    compass.fit(layer.getBounds(), {
      animate: false,
      maxZoom: 18,
      paddingTopLeft: [
        side ? Math.min(size.x * 0.45, $("sheet").offsetWidth + 48) : 32,
        88,
      ],
      paddingBottomRight: [
        74,
        side ? 45 : Math.min(size.y * 0.55, $("sheet").offsetHeight + 45),
      ],
    });
  }
  function setTab(tab) {
    if (!ctx) return;
    if (tab === "line" && recordedDrive(ctx.r)) return;
    ctx.tab = tab;
    for (const [name, el] of Object.entries(tabs)) el.hidden = name !== tab;
    for (const b of pane.querySelectorAll("[data-revise]"))
      b.setAttribute("aria-pressed", b.dataset.revise === tab);
    $("sheet").scrollTop = 0;
    world.getContainer().classList.toggle("lineEditing", tab === "line");
    text(
      "editHint",
      tab === "pins"
        ? "Tap the map or a pin. Waypoints save separately."
        : tab === "info"
          ? recordedDrive(ctx.r)
            ? "GPS track locked. Promote to a trail to edit the route."
            : "Cover changes save separately."
          : "",
    );
    draw();
    if (tab === "pins") pins();
  }
  for (const b of pane.querySelectorAll("[data-revise]"))
    b.onclick = () => setTab(b.dataset.revise);
  function status() {
    if (!ctx) return;
    const line = ctx.lines[ctx.index];
    const message =
      ctx.tool === "insert"
        ? "Tap the map to insert a point on the nearest leg."
        : ctx.tool === "extend"
          ? "Tap the map to extend this segment from its end."
          : ctx.chosen === null
            ? "Tap the line to select a point, or drag a handle."
            : "Point " +
              (ctx.chosen + 1) +
              " selected. Tap a new position or drag to move.";
    $("extendType").hidden = ctx.tool !== "extend";
    text("vertexHint", message);
    for (const b of pane.querySelectorAll("[data-vertex]"))
      b.setAttribute("aria-pressed", String(ctx.tool === b.dataset.vertex));
    $("vertexRemove").disabled = ctx.chosen === null || line.length <= 2;
    $("vertexUndo").disabled = !ctx.undo.length;
    $("vertexRedo").disabled = !ctx.redo.length;
    $("editSave").disabled = ctx.saving || !changed();
    text("editSave", ctx.saving ? "Saving…" : "Save changes");
    $("editSegment").value = String(ctx.index);
    for (const [i, o] of [...$("editSegment").options].entries())
      o.textContent =
        "Segment " + (i + 1) + " · " + ctx.lines[i].length + " points";
  }
  for (const id of fields) $(id).addEventListener("input", status);
  function draw() {
    if (!ctx) return;
    const { lines, index, tab } = ctx;
    routesLayer.clearLayers();
    ctx.path = L.polyline(lines, {
      weight: 8,
      opacity: 0.91,
      color: "white",
      interactive: false,
    }).addTo(routesLayer);
    for (const [i, s] of lines.entries()) {
      L.polyline(s, {
        color: tab !== "line" || i === index ? "#326bf6" : "#8795ae",
        weight: 4.7,
        interactive: false,
      }).addTo(routesLayer);
    }
    text(
      "readout",
      measure(profile(lines, false).total / 1000) +
        " · " +
        lines.length +
        (lines.length === 1 ? " segment" : " segments"),
    );
    showHandles();
    status();
  }
  function showHandles() {
    if (!ctx) return;
    const { lines, index, handles, chosen, tab } = ctx;
    handles.clearLayers();
    if (tab !== "line" || ctx.tool !== "move") return;
    const line = lines[index];
    const bounds = world.getBounds().pad(0.09);
    let previous = null,
      count = 0;
    for (let i = 0; i < line.length; i++) {
      if (i !== chosen && !bounds.contains(line[i])) continue;
      const pt = world.latLngToLayerPoint(line[i]);
      if (
        i !== chosen &&
        i !== line.length - 1 &&
        ((previous && pt.distanceTo(previous) < 30) || count >= 100)
      )
        continue;
      previous = pt;
      count++;
      const marker = L.marker(line[i], {
        draggable: true,
        autoPan: false,
        keyboard: true,
        title: "Point " + (i + 1),
        zIndexOffset: i === chosen ? 500 : 0,
        icon: L.divIcon({
          className: "editNode" + (i === chosen ? " picked" : ""),
          iconSize: [27, 27],
        }),
      }).addTo(handles);
      marker.on("click", () => {
        if (ctx?.saving || !ctx) return;
        ctx.chosen = ctx.chosen === i ? null : i;
        ctx.tool = "move";
        showHandles();
        status();
      });
      marker.on("dragend", () => {
        if (ctx && !ctx.saving) move(i, marker.getLatLng());
      });
    }
  }
  function setMode(tool) {
    if (!ctx) return;
    ctx.tool = tool;
    ctx.chosen = null;
    showHandles();
    status();
  }
  for (const b of pane.querySelectorAll("[data-vertex]"))
    b.onclick = () => setMode(b.dataset.vertex);
  $("editSegment").onchange = () => {
    ctx.index = +$("editSegment").value;
    ctx.chosen = null;
    draw();
    compass.fit(L.latLngBounds(ctx.lines[ctx.index]), {
      padding: [65, 105],
      maxZoom: 18,
    });
  };
  function modify(i, count, ...points) {
    if (!ctx || ctx.saving) return;
    const old = ctx.lines[ctx.index].splice(i, count, ...points);
    ctx.undo.push({ seg: ctx.index, i, old, points });
    ctx.redo = [];
    ctx.chosen = points.length && ctx.tool === "move" ? i : null;
    draw();
  }
  function move(i, ll) {
    const p = ctx.lines[ctx.index][i],
      pin = ll.wrap();
    const next = [pin.lat, pin.lng];
    next.node = p.node;
    next.time = p.time;
    modify(i, 1, next);
  }
  function historyStep(undo) {
    if (!ctx || ctx.saving) return;
    const src = undo ? ctx.undo : ctx.redo,
      dest = undo ? ctx.redo : ctx.undo;
    if (!src.length) return;
    const op = src.pop();
    ctx.index = op.seg;
    const add = undo ? op.old : op.points,
      remove = undo ? op.points : op.old;
    ctx.lines[op.seg].splice(op.i, remove.length, ...add);
    ctx.chosen = null;
    dest.push(op);
    draw();
  }
  $("vertexUndo").onclick = () => historyStep(true);
  $("vertexRedo").onclick = () => historyStep(false);
  $("vertexRemove").onclick = () => {
    if (ctx.chosen !== null && ctx.lines[ctx.index].length > 2)
      modify(ctx.chosen, 1);
  };
  function tap(location) {
    if (!ctx || ctx.saving) return;
    const ll = location.wrap();
    if (ctx.tab === "pins") return waypoint(ll);
    if (ctx.tab !== "line") return;
    const line = ctx.lines[ctx.index];
    if (ctx.tool === "move") {
      if (ctx.chosen !== null) {
        move(ctx.chosen, ll);
        ctx.chosen = null;
      } else {
        let min = 28;
        const cursor = world.latLngToLayerPoint(ll);
        for (const [i, p] of line.entries()) {
          const d = cursor.distanceTo(world.latLngToLayerPoint(p));
          if (d < min) {
            min = d;
            ctx.chosen = i;
          }
        }
      }
      showHandles();
      status();
      return;
    }
    const pt = [ll.lat, ll.lng];
    if (ctx.tool === "extend") {
      const how = $("extendMode").value;
      if (how === "free") return modify(line.length, 0, pt);
      const current = ctx,
        last = line.at(-1),
        length = line.length;
      const valid = () =>
        current === ctx &&
        !ctx.saving &&
        ctx.tool === "extend" &&
        ctx.tab === "line" &&
        ctx.lines[ctx.index] === line &&
        line.length === length &&
        last === line.at(-1) &&
        $("extendMode").value === how;
      text("vertexHint", "Finding a route…");
      return routing
        .leg(last, pt, how)
        .then(({ line: path }) => {
          if (valid()) modify(length, 0, ...path.slice(1));
        })
        .catch((e) => {
          if (valid()) text("vertexHint", e.message);
        });
    }
    let best = Infinity,
      slot = 1;
    const cursor = world.latLngToLayerPoint(ll);
    for (let i = 1; i < line.length; i++) {
      const dist = L.LineUtil.pointToSegmentDistance(
        cursor,
        world.latLngToLayerPoint(line[i - 1]),
        world.latLngToLayerPoint(line[i]),
      );
      if (dist < best) {
        best = dist;
        slot = i;
      }
    }
    const time = (p) =>
      Date.parse(p.time || p.node?.querySelector("time")?.textContent);
    const t0 = time(line[slot - 1]),
      t1 = time(line[slot]);
    if (t1 > t0) pt.time = new Date((t0 + t1) / 2).toISOString();
    modify(slot, 0, pt);
  }
  function waypoint(at) {
    if (!ctx || ctx.saving) return;
    trailView.edit("waypoint", null, at || world.getCenter(), ctx.r, ctx.lines);
  }
  $("editAddPin").onclick = () => waypoint();
  $("editCover").onclick = () => {
    if (ctx) trailView.edit("cover", null, null, ctx.r, ctx.lines);
  };
  $("saveOriginal").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(ctx.original);
    a.download = ctx.r.name + ".gpx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  function pins() {
    if (!ctx) return;
    const list = $("editPinList");
    list.replaceChildren();
    const { r, lines } = ctx;
    waypointLayer.clearLayers();
    trailView.addMapPhotos(r, waypointLayer, null, lines);
    for (const w of trailView.pointsFor(r, lines)) {
      const b = document.createElement("button"),
        title = document.createElement("span");
      title.textContent = w.name || "Waypoint";
      if (w.photos?.length) {
        const img = new Image();
        fieldbookSession.image(
          img,
          media("waypoints", w, w.photos[0]) + "?thumb=300x300",
        );
        img.alt = "";
        b.append(img);
      } else b.append(pointSymbol(w.icon));
      b.append(title, "Edit");
      b.onclick = () => trailView.edit("waypoint", w, null, r, lines);
      list.append(b);
    }
  }
  function refresh() {
    if (!ctx) return;
    const r = state.routes?.find((v) => v.id === ctx.r.id);
    if (!r || ctx.actor !== state.actor) {
      close();
      showPage("library");
      return;
    }
    ctx.r = r;
    const cover = trailView.cover(r);
    $("editCover").querySelector("img")?.remove();
    $("editCover").querySelector("span").textContent = cover
      ? "Change cover"
      : "Add cover";
    if (cover) {
      const img = new Image();
      img.alt = "";
      fieldbookSession.image(img, media("trails", r, cover) + "?thumb=600x0");
      $("editCover").prepend(img);
    }
    pins();
  }
  function feedback() {
    if (ctx) text("editHint", $("status").textContent);
  }
  $("editCancel").onclick = () => {
    if (canLeave()) trailView.open(ctx.r);
  };
  $("editSave").onclick = async () => {
    if (!ctx || ctx.saving || !changed()) return;
    for (const id of fields) {
      if (
        !$(id).checkValidity() ||
        (id === "editName" && !$(id).value.trim())
      ) {
        setTab("info");
        $(id).focus();
        $(id).reportValidity();
        return;
      }
    }
    const edit = ctx,
      { base, actor } = edit;
    const [name, score, drive, surfaceType, clearance, notes] = values();
    const original = JSON.parse(edit.before);
    const description = original.slice(1).every((v, i) => v === values()[i + 1])
      ? base.description
      : [
          edit.source || "Imported GPX",
          "Segment " + edit.seg + " • " + surfaceType,
          "Difficulty " +
            (score ? score + "/10" : "unknown") +
            " • Clearance " +
            (clearance ? clearance + " in" : "unknown"),
          "Drivetrain: " + drive,
          storeTrailText(notes),
        ]
          .filter(Boolean)
          .join("\n");
    const args = {
      kind: "trailEdit",
      trail: base.id,
      name,
      description,
      baseName: base.name,
      baseDescription: base.description,
      baseGpx: base.gpx,
    };
    edit.saving = true;
    status();
    pane.inert = true;
    try {
      const jobs = await pendingJobs(actor);
      if (ctx !== edit || actor !== state.actor) return;
      if (
        jobs.some(
          (j) =>
            j.fields.trail === base.id &&
            (j.fields.kind === "trailEdit" ||
              (edit.undo.length && j.fields.source)),
        )
      )
        throw Error("Sync this trail’s pending edits from your profile first.");
      if (edit.undo.length) {
        if (edit.lines.some((s) => !profile([s], false).total))
          throw Error("Each segment needs at least two distinct points.");
        const hidden = sources(base);
        args.baseSkipped = JSON.stringify(hidden);
        args.gpx = edit.track.serialize(
          edit.lines,
          new Set(hidden.map((s) => Number(s.split(":").at(-1)))),
        );
      }
      const key = await enqueue("garage/" + base.id, args);
      if (ctx !== edit || actor !== state.actor) return;
      const pending = (await pendingJobs(actor)).some((j) => j.key === key);
      if (ctx !== edit || actor !== state.actor) return;
      if (pending) {
        if (uploadErrors.get(key) === editConflict) {
          text("editHint", editConflict);
          return;
        }
        edit.undo = [];
        edit.before = JSON.stringify(values());
        edit.saving = false;
        showPage(recordedDrive(base) ? "drives" : "library");
        msg("Trail edit pending on this device. Reconnect to sync.");
        return;
      }
      const saved = state.routes.find((v) => v.id === base.id);
      if (
        !saved ||
        saved.name !== name ||
        saved.description !== description ||
        (args.gpx && base.gpx === saved.gpx)
      )
        throw Error("Saved. Reload TrailSpotr to see the updated trail.");
      trailView.open(saved);
      trailView.notice(
        recordedDrive(saved) ? "Drive updated." : "Trail updated.",
      );
    } catch (err) {
      text("editHint", err.message);
    } finally {
      pane.inert = false;
      edit.saving = false;
      if (edit === ctx) status();
    }
  };
  return {
    open,
    close,
    render,
    fit,
    refresh,
    tap,
    waypoint,
    feedback,
    canLeave,
    action: () =>
      ctx?.tab === "pins"
        ? "Add waypoint"
        : ctx?.tab === "line" && ctx.tool !== "move"
          ? "Add point"
          : "",
  };
}
