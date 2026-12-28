"use strict";

// PocketBase stores these three characters as entities in trail descriptions,
// drive notes and comments. Decode once for textContent and form values.
function trailText(value) {
  return (value || "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function storeTrailText(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// The whole object is authoritative, including omitted fields. Only old
// records without one need the description parser. Never parse edited notes.
function trailDetails(r) {
  const lines = trailText(r.description).split(/\r?\n/);
  const source = /^(Imported GPX|Recorded GPS|From drive|Drawn route)$/.test(lines[0])
    ? lines.shift() : "";
  if (r.offroad && typeof r.offroad === "object")
    return { source, notes: lines.join("\n"), offroad: r.offroad };

  const offroad = {}, notes = [];
  for (const line of lines) {
    const road = line.match(/^Segment ([1-9]\d*) • (Sand|Rock|Mud|Gravel|Mixed|Unknown)$/);
    const grade = line.match(
      /^Difficulty (?:(10|[1-9])\/10|unknown) • Clearance (unknown|(?:\d+(?:\.\d+)?|\.\d+) in)$/,
    );
    const drive = line.match(/^Drivetrain:\s*(Unknown|4WD|AWD|2WD|4x4 Lockers|4x4|4x2)$/i);
    const access = line.match(/^Access: (.*) • (date unknown|\d{4}-\d{2}-\d{2})$/);
    if (road) {
      offroad.segment = Number(road[1]);
      offroad.surface = road[2] === "Unknown" ? null : road[2];
    } else if (grade) {
      offroad.difficulty = Number(grade[1]) || null;
      offroad.clearanceIn = grade[2] === "unknown" ? null : parseFloat(grade[2]);
    } else if (drive) {
      const key = drive[1].toUpperCase();
      offroad.drivetrain = key === "UNKNOWN" ? null :
        ({ "4X4": "4WD", "4X2": "2WD", "4X4 LOCKERS": "4x4 Lockers" }[key] || key);
    } else if (access) {
      offroad.accessSource = access[1] === "unverified" ? null : access[1];
      offroad.verifiedOn = access[2] === "date unknown" ? null : access[2];
    } else {
      const score = line.match(/^Difficulty\s+(10|[1-9])\s*\/\s*10$/i);
      if (score) offroad.difficulty = Number(score[1]);
      else notes.push(line);
    }
  }
  return { source, notes: notes.join("\n"), offroad };
}

function offroadFields(score, clearance, drive, road, segment, source, verified) {
  return {
    difficulty: score ? Number(score) : null,
    clearanceIn: clearance === "" ? null : Number(clearance),
    drivetrain: drive && drive !== "Unknown" ? drive : null,
    surface: road && road !== "Unknown" ? road : null,
    segment: segment ? Number(segment) : null,
    accessSource: source || null,
    verifiedOn: verified || null,
  };
}

// Keep existing nonstandard values selectable, without injecting HTML.
function selectSpec(id, value) {
  const control = $(id);
  for (const option of [...control.options])
    if (option.dataset.extra) option.remove();
  control.value = value || "Unknown";
  if (value && !control.value) {
    const option = new Option(value, value);
    option.dataset.extra = "1";
    control.add(option);
    control.value = value;
  }
}

// Keep 4WD on the wire for pre-existing trails and queued uploads.
function drivetrainLabel(value) {
  return value === "4WD" ? "4x4" : value;
}

// Some migrated GPX records still contain complete generated spec blocks.
// Hide only those blocks in the card; preserve the original on unrelated edits.
function trailDescription(r) {
  const { notes } = trailDetails(r);
  return notes.replace(
    /^Segment [1-9]\d* • (?:Sand|Rock|Mud|Gravel|Mixed|Unknown)\nDifficulty (?:(?:10|[1-9])\/10|unknown)(?: • Clearance (?:unknown|[\d.]+ in))?\nDrivetrain: (?:Unknown|4WD|AWD|2WD|4x4 Lockers|4x4|4x2)\nAccess: .* • (?:date unknown|\d{4}-\d{2}-\d{2})(?:\n|$)/gm,
    "",
  ).trim();
}

function trailConditions(r) {
  const { source, notes, offroad: s } = trailDetails(r);
  return [
    source,
    [s.segment && `Segment ${s.segment}`, s.surface].filter(Boolean).join(" • "),
    [s.difficulty && `Difficulty ${s.difficulty}/10`,
      s.clearanceIn != null && `Clearance ${s.clearanceIn} in`].filter(Boolean).join(" • "),
    s.drivetrain && `Drivetrain: ${drivetrainLabel(s.drivetrain)}`,
    `Access: ${s.accessSource || "unverified"} • ${s.verifiedOn || "date unknown"}`,
    notes,
  ].filter(Boolean).join("\n");
}

function setupTrailPage() {
  let generation = 0,
    current = null,
    map = null,
    drawLayer,
    pins,
    dot,
    course,
    sections,
    selectedSection,
    segments,
    position,
    ratio = 0;
  let picker = null,
    marker,
    photoURL,
    noticeTimer,
    editKind,
    editingPoint,
    gpsPin,
    manualPin,
    placement,
    selectedFile,
    photoVersion = 0,
    moveVersion = 0,
    checking = false,
    saving = false;
  const iconPicker = setupIconPicker((name) => {
    if (marker) marker.getElement().replaceChildren(pointSymbol(name));
  });
  const plot = $("elevationPlot");
  const el = (type, label, style) => {
    const node = document.createElement(type);
    if (label != null) node.textContent = label;
    if (style) node.className = style;
    return node;
  };
  const text = (id, value) => ($(id).textContent = value);
  const height = (n) =>
    Number.isFinite(n)
      ? $("units").value === "mi"
        ? Math.round(n * 3.28084) + " ft"
        : Math.round(n) + " m"
      : "—";
  const usable = (name) =>
    name &&
    !name.startsWith("wanderer_route_placeholder_") &&
    /\.(jpeg|jpg|png|webp|avif)$/i.test(name);
  function cover(r) {
    const photos = r.photos || [];
    return usable(photos[r.thumbnail])
      ? photos[r.thumbnail]
      : photos.find(usable);
  }
  function photoPoints(r) {
    return (state.waypoints || []).filter(
      (w) => w.trail === r.id && w.photos?.some(usable),
    );
  }
  function coverSource(r) {
    const photo = cover(r);
    if (photo) return media("trails", r, photo);
    const pin = photoPoints(r)[0];
    return pin ? media("waypoints", pin, pin.photos.find(usable)) : null;
  }
  function enlarge(src, title, change) {
    $("editShownPoint").hidden = !change;
    $("editShownPoint").onclick = () => {
      $("picture").close();
      change();
    };
    fieldbookSession.image($("large"), src);
    $("large").alt = title;
    text("caption", title);
    $("picture").showModal();
  }
  function makeImage(src, alt) {
    const image = new Image();
    image.alt = alt;
    image.loading = "lazy";
    fieldbookSession.image(image, src);
    return image;
  }
  function thumbnail(src, w) {
    const wrap = el("span", null, "waypointImage");
    wrap.append(makeImage(src + "?thumb=300x300", w.name), pointSymbol(w.icon));
    return wrap;
  }
  function pointsFor(r, track) {
    const list = (state.waypoints || []).filter((w) => w.trail === r.id);
    const skipped = new Set(
      (state.skipped || [])
        .filter((v) => v.trail === r.id)
        .map((v) => v.source),
    );
    for (const w of track?.waypoints || []) {
      if (skipped.has(w.source)) continue;
      list.push({ ...w, icon: "location-dot" });
    }
    return list;
  }
  function addMapPhotos(r, group, choose, track = segments) {
    for (const w of pointsFor(r, track)) {
      const name = w.name || "Waypoint",
        file = w.photos?.find(usable);
      const url = file ? media("waypoints", w, file) : null;
      const pin = L.marker([w.lat, w.lon], {
        title: name,
        alt: name,
        riseOnHover: true,
        icon: L.divIcon({
          html: url ? thumbnail(url, w) : pointSymbol(w.icon),
          className: url ? "photoPin" : "newPin savedPin",
          iconSize: url ? [39, 39] : [34, 34],
          iconAnchor: url ? [19, 46] : [17, 41],
        }),
      }).addTo(group);
      const change = ownsTrail(r)
        ? () => edit("waypoint", w, null, r, track)
        : null;
      pin.on("click", () => {
        if (choose) choose(w);
        if (url) enlarge(url, name, change);
        else change?.();
      });
      if (!url) pin.bindTooltip(el("span", name));
    }
  }
  function bindHold(m) {
    const box = m.getContainer();
    let timer = 0,
      start = null,
      suppress = 0;
    const cancel = () => {
      clearTimeout(timer);
      timer = 0;
      start = null;
    };
    function allowed() {
      return (
        state.actor &&
        !shared &&
        !document.querySelector("dialog[open]") &&
        ((m === world && surface === "revise") ||
          (m === map && surface === "trailPage" && ownsTrail(current)) ||
          (m === world &&
            surface === "browse" &&
            navWatch === null &&
            !selected?.log &&
            (!selected || ownsTrail(selected.r))))
      );
    }
    function launch(p) {
      cancel();
      if (!allowed()) return;
      suppress = performance.now() + 750;
      if (surface === "revise") return planEdit.waypoint(p);
      if (m === map) return edit("waypoint", null, p);
      const rows = selected ? [selected.r] : trails().filter(ownsTrail);
      if (!rows.length) {
        $("notice").textContent =
          "Save a trail in Plan before adding waypoints.";
        return;
      }
      const openAt = async (r) => {
        const data = await routeGps(r);
        if (allowed() && state.routes?.some((item) => item.id === r.id))
          edit("waypoint", null, p, r, data);
      };
      if (rows.length === 1) return openAt(rows[0]);
      const select = $("targetTrail");
      select.replaceChildren(...rows.map((r) => new Option(r.name, r.id)));
      $("cancelTrail").onclick = () => $("chooseTrail").close();
      $("placeOnTrail").onclick = () => {
        const r = rows.find((r) => r.id === select.value);
        $("chooseTrail").close();
        if (r) openAt(r);
      };
      $("chooseTrail").showModal();
    }
    const ignore = (e) =>
      e.target.closest(
        ".leaflet-control,.leaflet-marker-icon,.leaflet-popup,button,a,input",
      );
    box.addEventListener(
      "pointerdown",
      (e) => {
        cancel();
        suppress = 0;
        if (e.button !== 0 || !e.isPrimary || !allowed() || ignore(e)) return;
        start = { x: e.clientX, y: e.clientY };
        const point = m.mouseEventToLatLng(e);
        timer = setTimeout(() => launch(point), 580);
      },
      true,
    );
    box.addEventListener(
      "pointermove",
      (e) => {
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 9)
          cancel();
      },
      true,
    );
    for (const name of [
      "pointerup",
      "pointercancel",
      "pointerleave",
      "lostpointercapture",
    ])
      box.addEventListener(name, cancel, true);
    m.on("movestart zoomstart unload", cancel);
    box.addEventListener(
      "contextmenu",
      (e) => {
        if (ignore(e) || !allowed()) return;
        e.preventDefault();
        if (performance.now() > suppress) launch(m.mouseEventToLatLng(e));
      },
      true,
    );
    box.addEventListener(
      "click",
      (e) => {
        if (performance.now() < suppress) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      },
      true,
    );
  }
  function notice(message) {
    clearTimeout(noticeTimer);
    text("trailMessage", message);
    $("trailStatus").hidden = !message;
    if (message)
      noticeTimer = setTimeout(() => {
        $("trailStatus").hidden = true;
      }, 7500);
  }
  $("trailDismiss").onclick = () => notice("");
  function makeMap(id) {
    const result = L.map(id, {
      attributionControl: false,
      zoomControl: false,
      preferCanvas: true,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
      maxZoom: 21,
      minZoom: 2,
    });
    L.control.zoom({ position: "topright" }).addTo(result);
    L.control.attribution({ prefix: false }).addTo(result);
    return result;
  }
  function dispose(m) {
    if (m) {
      tiles.delete(m);
      m.remove();
    }
  }
  function fit(m) {
    if (!m) return;
    m.invalidateSize({ pan: false });
    if (!segments?.length) {
      m.setView([20, 0], 2);
      return;
    }
    const part = selectedSection?.index ?? -1;
    const bounds = L.latLngBounds(part === -1 ? segments : [segments[part]]);
    if (part === -1)
      for (const w of pointsFor(current, segments))
        bounds.extend([w.lat, w.lon]);
    m.fitBounds(bounds, {
      paddingTopLeft: [28, 48],
      paddingBottomRight: [50, 28],
      maxZoom: 17,
      animate: false,
    });
  }
  function lines(m, special) {
    const layer = L.featureGroup().addTo(m);
    segments.forEach((s, i) => {
      const active = special === -1 || i === special;
      L.polyline(s, {
        color: "#fff",
        opacity: active ? 0.93 : 0.42,
        weight: 8,
        interactive: false,
      }).addTo(layer);
      L.polyline(s, {
        color: active ? "#306beb" : "#67788a",
        opacity: active ? 1 : 0.6,
        weight: active ? 4.5 : 3,
        interactive: false,
      }).addTo(layer);
    });
    if (segments.length) {
      const points = special < 0 ? segments : [segments[special]];
      [points[0][0], points.at(-1).at(-1)].forEach((p, i) =>
        L.circleMarker(p, {
          radius: 6,
          color: "#fff",
          weight: 2,
          fillOpacity: 1,
          fillColor: i ? "#18191b" : "#119775",
          interactive: false,
        }).addTo(layer),
      );
    }
    return layer;
  }
  function follow(f, pan = true) {
    ratio = Math.max(0, Math.min(1, f));
    position = pointAlong(selectedSection, ratio);
    if (!position) return;
    const { lat, lng, distance, index, h } = position;
    dot.setLatLng([lat, lng]);
    if (pan && !map.getBounds().pad(-0.05).contains(dot.getLatLng()))
      map.panTo(dot.getLatLng(), { animate: false });
    const cursor = $("heightCursor");
    cursor.style.left = ratio * 100 + "%";
    cursor.style.setProperty(
      "--height",
      elevationY(selectedSection, h) / 1.6 + "%",
    );
    const label =
      measure(distance / 1000) + (Number.isFinite(h) ? " · " + height(h) : "");
    text("cursorStats", label);
    text("segmentAt", "Segment " + (index + 1));
    plot.setAttribute("aria-valuenow", Math.round(ratio * 100));
    plot.setAttribute(
      "aria-valuetext",
      "Segment " + (index + 1) + ", " + label,
    );
  }
  function chart(section, at = 0, refit = true) {
    selectedSection = section;
    if (drawLayer) drawLayer.remove();
    drawLayer = lines(map, section.index);
    if (refit) fit(map);
    const { line, area, breaks } = elevationPaths(section);
    const graph = $("heightGraph");
    graph.replaceChildren();
    const svg = (parent, name, attrs) => {
      const elem = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [k, v] of Object.entries(attrs)) elem.setAttribute(k, v);
      parent.append(elem);
      return elem;
    };
    const grad = svg(svg(graph, "defs", {}), "linearGradient", {
      id: "profileFill",
      x1: 0,
      x2: 0,
      y1: 0,
      y2: 1,
    });
    for (const [offset, opacity] of [
      [0, 0.34],
      [1, 0.035],
    ])
      svg(grad, "stop", {
        offset,
        "stop-color": "currentColor",
        "stop-opacity": opacity,
      });
    svg(graph, "path", { d: area, fill: "url(#profileFill)" });
    svg(graph, "path", {
      d: line,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2,
      "vector-effect": "non-scaling-stroke",
      "stroke-linejoin": "round",
    });
    svg(graph, "path", {
      d: breaks,
      stroke: "var(--muted)",
      "stroke-dasharray": "3 4",
      opacity: 0.55,
      "vector-effect": "non-scaling-stroke",
    });
    text("axisHigh", section.pairs ? height(section.high) : "");
    text(
      "axisLow",
      section.pairs && section.high !== section.low ? height(section.low) : "",
    );
    text("profileStart", measure(section.start / 1000));
    text("profileEnd", measure(section.end / 1000));
    text(
      "noHeight",
      !section.legs.length
        ? "Track unavailable"
        : !section.pairs
          ? section.index < 0
            ? "No elevation in this track"
            : "No elevation in this segment"
          : "",
    );
    text(
      "profileHint",
      !section.legs.length
        ? "A GPX track is needed to follow the route."
        : section.pairs
          ? "Slide along the chart to follow the route on the map."
          : "Slide to explore by distance. Elevation requires recorded heights.",
    );
    text(
      "statDistance",
      course.total ? measure((section.end - section.start) / 1000) : "—",
    );
    text("statUp", height(section.pairs ? section.up : null));
    text("statDown", height(section.pairs ? section.down : null));
    text("statHigh", height(section.high));
    for (const b of $("segmentTabs").children)
      b.setAttribute(
        "aria-pressed",
        String(+b.dataset.index === section.index),
      );
    plot.tabIndex = section.legs.length ? 0 : -1;
    $("heightCursor").hidden = !section.legs.length;
    if (!section.legs.length) {
      text("cursorStats", "");
      text("segmentAt", "");
      text("profileStart", "");
      text("profileEnd", "");
    }
    follow(at, false);
  }
  function pointer(e) {
    if (!position) return;
    const b = plot.getBoundingClientRect();
    follow((e.clientX - b.left) / b.width);
  }
  plot.onpointerdown = (e) => {
    plot.setPointerCapture(e.pointerId);
    pointer(e);
  };
  plot.onpointermove = (e) => {
    if (e.pointerType === "mouse" || plot.hasPointerCapture(e.pointerId))
      pointer(e);
  };
  plot.onwheel = (e) => {
    if (!position || e.ctrlKey) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if ((ratio === 1 && delta > 0) || (ratio === 0 && delta < 0)) return;
    e.preventDefault();
    follow(ratio + Math.sign(delta) * Math.min(0.08, Math.abs(delta) / 1400));
  };
  plot.onkeydown = (e) => {
    if (!position) return;
    const values = {
      ArrowRight: ratio + 0.01,
      ArrowLeft: ratio - 0.01,
      ArrowUp: ratio + 0.01,
      ArrowDown: ratio - 0.01,
      PageUp: ratio + 0.1,
      PageDown: ratio - 0.1,
      Home: 0,
      End: 1,
    };
    if (Object.hasOwn(values, e.key)) {
      e.preventDefault();
      follow(values[e.key]);
    }
  };
  function jump(w) {
    if (!course.total) return;
    const close = nearest(course, L.latLng(w.lat, w.lon));
    const distance =
      w.distance_from_start > 0 && w.distance_from_start <= course.total
        ? w.distance_from_start
        : close.along;
    if (selectedSection.index !== -1)
      chart(sections[0], distance / course.total);
    else follow(distance / course.total);
  }
  function renderPoints() {
    const list = $("waypointList");
    pins.clearLayers();
    list.replaceChildren();
    addMapPhotos(current, pins, jump);
    const editable = ownsTrail(current);
    const points = pointsFor(current, segments);
    for (const w of points)
      if (course.total)
        w.distance_from_start = nearest(
          course,
          L.latLng(w.lat, w.lon),
          w.distance_from_start,
        ).along;
    text("pointCount", points.length);
    if (!points.length)
      list.append(
        el("p", "Mark a crossing, campsite or lookout with an icon or photo."),
      );
    points.sort((a, b) => a.distance_from_start - b.distance_from_start);
    points.forEach((w, i) => {
      const file = w.photos?.find(usable),
        src = file ? media("waypoints", w, file) : null;
      const title = w.name || "Waypoint " + (i + 1);
      const row = el("button", null, "pointRow");
      const label = el("span", title);
      label.append(
        el(
          "small",
          Number.isFinite(w.distance_from_start)
            ? measure(w.distance_from_start / 1000) + " from start"
            : "Saved waypoint",
        ),
      );
      const symbol = el("i");
      symbol.append(pointSymbol(w.icon));
      row.append(src ? thumbnail(src, w) : symbol, label);
      const move = () => {
        jump(w);
        if (!map.getBounds().contains([w.lat, w.lon]))
          map.panTo([w.lat, w.lon]);
      };
      row.onclick = () => {
        move();
        if (src)
          enlarge(src, title, editable ? () => edit("waypoint", w) : null);
        else {
          $("trailInset").scrollIntoView({ block: "center" });
          L.popup()
            .setLatLng([w.lat, w.lon])
            .setContent(el("b", title))
            .openOn(map);
        }
      };
      const entry = el("div", null, "pointEntry"),
        modify = el("button", "Edit", "pointEdit");
      modify.setAttribute("aria-label", "Edit " + title);
      modify.onclick = () => edit("waypoint", w);
      entry.append(row);
      if (editable) entry.append(modify);
      list.append(entry);
    });
  }
  // Duration is elapsed seconds measured from the GPX timestamps. A drawing
  // with no time data is different from a zero-minute drive.
  function elapsed(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return "—";
    const total = Math.max(1, Math.round(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor(total / 60) % 60;
    const s = total % 60;
    if (h) return h + "h " + String(m).padStart(2, "0") + "m";
    if (m) return m + "m" + (s ? " " + s + "s" : "");
    return s + "s";
  }
  function trailSummary(r) {
    const knownStart =
      r.gpx &&
      Number.isFinite(r.lat) &&
      Number.isFinite(r.lon) &&
      Math.abs(r.lat) <= 90 &&
      Math.abs(r.lon) <= 180 &&
      (r.lat !== 0 || r.lon !== 0);
    const label =
      r.location?.trim() ||
      (knownStart ? r.lat.toFixed(5) + ", " + r.lon.toFixed(5) : "");
    const spec = trailDetails(r).offroad;
    const { difficulty: score, drivetrain } = spec;
    const grade = score
      ? score <= 3
        ? "easy"
        : score <= 6
          ? "moderate"
          : "difficult"
      : r.offroad || "difficulty" in spec ? "" : r.difficulty;
    const rating = {
      easy: "Easy",
      moderate: "Intermediate",
      difficult: "Hard",
    }[grade];
    const drive = drivetrainLabel(drivetrain) || "—";
    const angle = score ? (score - 5.5) * 16 :
      ({ easy: -54, moderate: 0, difficult: 54 }[grade] ?? null);
    return {
      label,
      grade: rating ? grade : "",
      angle,
      rating,
      difficulty: score ? score + "/10" : rating || "—",
      drive,
    };
  }
  function trailFacts(r) {
    const { label, grade, angle, rating, difficulty, drive } = trailSummary(r);
    const place = $("trailLocation");
    place.textContent = label;
    place.parentElement.hidden = !label;
    place.parentElement.title = label.startsWith("Near ")
      ? "Approximate trailhead location · GeoNames (CC BY 4.0)"
      : "Trailhead location";
    $("ratingCell").dataset.level = grade;
    $("difficultyNeedle").setAttribute("transform", `rotate(${angle ?? 0} 12 17)`);
    $("ratingCell").title = rating || "No difficulty rating";
    text("statDifficulty", difficulty);
    text("statDrivetrain", drive);
    routing.showTime("statTime", r.duration, recordedDrive(r) ? null : course);
  }
  async function promote() {
    const drive = current,
      actor = state.actor,
      token = generation;
    const active = () =>
      actor === state.actor && current?.id === drive.id && generation === token;
    if (!actor || !recordedDrive(drive)) return;
    const action = $("trailManage");
    action.disabled = true;
    try {
      if (!drive.promotedTrail) {
        const jobs = await pendingJobs(actor);
        if (!active()) return;
        if (
          jobs.some(
            (j) =>
              j.fields.trail === drive.id && j.fields.kind !== "promoteDrive",
          )
        )
          return notice(
            "Sync pending drive changes from your profile before promoting.",
          );
        text("trailManage", "Creating trail…");
        await enqueue("garage/" + drive.id, {
          kind: "promoteDrive",
          trail: drive.id,
        });
      }
      if (!active()) return;
      const copy = trails().find((t) => t.id === current.promotedTrail);
      if (copy) {
        await open(copy, "library");
        if (!drive.promotedTrail && current?.id === copy.id)
          notice(
            "Private trail created. Your original GPS recording is in Drives.",
          );
      } else
        notice(
          "Check pending uploads in your profile. You can retry promotion from this drive.",
        );
    } catch (error) {
      if (active()) notice(error.message);
    } finally {
      action.disabled = false;
      if (active()) driveButton(current);
    }
  }
  function driveButton(r) {
    const copy = !!r.promotedTrail;
    const action = $("trailManage");
    text("trailManage", copy ? "View trail" : "Promote to trail");
    action.title = copy
      ? "Open your editable trail"
      : "Create a private, editable copy with the GPS route, cover and waypoints";
    action.onclick = promote;
  }
  function refreshPage() {
    if (!current) return;
    const r = state.routes?.find((v) => v.id === current.id);
    if (!r) {
      showPage("library");
      return;
    }
    if (r.gpx !== current.gpx) {
      open(r);
      return;
    }
    current = r;
    const editable = ownsTrail(r);
    $("editSaved").hidden = !editable || !r.gpx;
    $("coverButton").hidden =
      $("addWaypoint").hidden =
      $("trailManage").hidden =
        !editable;
    if (recordedDrive(r)) driveButton(r);
    text("detailHeading", recordedDrive(r) ? "Drive details" : "Trail description");
    $("exportTrack").hidden = !r.gpx;
    if (r.gpx) {
      $("exportTrack").href = media("trails", r, r.gpx);
      $("exportTrack").download = r.name + ".gpx";
      $("exportTrack").onclick = fieldbookSession.active
        ? wrap(async () => {
            const data = await routeGps(r);
            if (!data.original || current?.id !== r.id)
              return notice("Couldn’t export this GPX. Try again.");
            const link = document.createElement("a");
            link.href = URL.createObjectURL(data.original);
            link.download = r.name + ".gpx";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
          })
        : null;
    }
    text("trailName", r.name);
    trailFacts(r);
    const photo = cover(r),
      coverImg = $("trailCover"),
      src = coverSource(r);
    text("coverLabel", photo ? "Change cover" : "Add cover");
    coverImg.hidden = !src;
    if (src) {
      coverImg.onerror = () => {
        coverImg.hidden = true;
      };
      if (!fieldbookSession.matches(coverImg, src))
        fieldbookSession.image(coverImg, src);
    } else fieldbookSession.image(coverImg);
    text(
      "trailNotes",
      recordedDrive(r) ? trailConditions(r) || "No trail conditions recorded."
        : trailDescription(r) || "No description yet.",
    );
    renderComments(r, $("commentList"), $("commentCount"));
    if (pins) renderPoints();
  }
  function renderComments(r, list, count) {
    list.replaceChildren();
    const comments = (state.comments || []).filter((c) => c.trail === r.id);
    count.textContent = comments.length;
    if (!comments.length) list.append(el("p", "No comments yet."));
    for (const c of comments) {
      const line = el("article", null, "commentLine"),
        head = el("div", null, "trailBar");
      head.append(
        el(
          "b",
          c.author === state.actor
            ? state.username
            : c.expand?.author?.username || "Driver",
        ),
        el("small", new Date(c.created.replace(" ", "T")).toLocaleDateString()),
      );
      line.append(head, el("p", trailText(c.text)));
      list.append(line);
    }
  }
  function showTerrain() {
    $("terrainInfo").hidden = !(segments.estimated || segments.terrainFailed);
    $("terrainDetail").disabled = false;
    $("terrainDetail").hidden = segments.estimated === "detail";
    text(
      "terrainLabel",
      segments.estimated === "detail"
        ? "Estimated · Mapzen terrain"
        : segments.terrainFailed
          ? "Terrain unavailable"
          : "Estimated · NOAA ETOPO1 · coarse terrain",
    );
    text("terrainDetail", segments.terrainFailed ? "Retry" : "Improve detail");
  }
  function close() {
    generation++;
    current = null;
    routing.hideTime("statTime");
    $("editSaved").hidden = true;
    $("editSaved").onclick = null;
    dispose(map);
    map = null;
    pins = null;
    dot = null;
    position = null;
    drawLayer = null;
    selectedSection = null;
    $("photoEditor").close();
    fieldbookSession.image($("trailCover"));
    $("exportTrack").removeAttribute("href");
    $("exportTrack").onclick = null;
    segments = course = sections = null;
    $("commentForm").reset();
    for (const id of [
      "waypointList",
      "commentList",
      "heightGraph",
      "segmentTabs",
    ])
      $(id).replaceChildren();
    notice("");
  }
  async function open(r, origin = "library") {
    if (!state.actor || shared) return;
    const meta = activity(r);
    if (meta.recorded && origin !== "atlasNav") origin = "drives";
    switchScreen(meta.recorded ? "drives" : "library", "trailPage");
    $("editSaved").lastChild.textContent = meta.recorded
      ? "Edit drive"
      : "Edit trail";
    $("trailManage").disabled = false;
    $("trailManage").title = "";
    text("trailManage", "Trail log & sharing");
    const token = ++generation;
    current = r;
    $("trailPage").scrollTop = 0;
    text("trailName", r.name);
    $("trailName").focus({ preventScroll: true });
    text(
      "trailMeta",
      (r.public ? "Public" : "Private") +
        " · " +
        (meta.recorded
          ? "GPS recording · " + (r.date || r.created).slice(0, 10)
          : meta.promoted
            ? "From drive"
            : meta.drawn
              ? "Drawn route"
              : "Imported GPX"),
    );
    $("trailBack").lastChild.textContent =
      origin === "home"
        ? "Home"
        : origin === "atlasNav"
          ? "Map"
          : origin === "drives"
            ? "Drives"
            : "Trails";
    $("trailBack").onclick = () =>
      origin === "atlasNav" ? openTrail(current) : showPage(origin);
    $("trailFull").onclick = () => openTrail(current);
    $("editSaved").onclick = () => planEdit.open(current);
    $("terrainInfo").hidden = true;
    $("trailManage").onclick = () => {
      const saved = current;
      reviewTrail(saved, "library");
      text("backList", "← Trail details");
      $("backList").onclick = () => open(saved, origin);
    };
    $("commentForm").reset();
    $("addWaypoint").disabled = true;
    text("cursorStats", "Loading track…");
    for (const id of [
      "statDistance",
      "statUp",
      "statDown",
      "statHigh",
      "pointCount",
      "axisHigh",
      "axisLow",
      "segmentAt",
      "profileStart",
      "profileEnd",
      "noHeight",
      "profileHint",
    ])
      text(id, "");
    $("heightCursor").hidden = true;
    refreshPage();
    const linesData = await routeGps(r);
    if (token !== generation || current?.id !== r.id || surface !== "trailPage")
      return;
    segments = linesData;
    showTerrain();
    $("terrainDetail").onclick = async () => {
      const detailed = !linesData.terrainFailed;
      if (
        detailed &&
        !confirm(
          "Get detailed elevation for this trail? Umbrel requests terrain tiles from Mapzen on Amazon S3. The provider sees the approximate area and server IP. Your GPX, waypoints and account are never sent.",
        )
      )
        return;
      const btn = $("terrainDetail");
      btn.disabled = true;
      text("terrainLabel", "Calculating terrain…");
      try {
        await terrain.calculate(linesData, detailed);
        if (token !== generation || current?.id !== r.id) return;
        summarizeRoute(current, segments);
        const index = selectedSection.index;
        course = profile(segments, false);
        sections = elevationSections(course);
        chart(
          sections.find((s) => s.index === index) || sections[0],
          ratio,
          false,
        );
        showTerrain();
      } catch {
        if (token !== generation) return;
        showTerrain();
        notice(
          "Terrain unavailable. The current track was kept. Try again when online.",
        );
      } finally {
        if (token === generation) btn.disabled = false;
      }
    };
    course = profile(segments, false);
    trailFacts(current);
    sections = elevationSections(course);
    map = makeMap("trailInset");
    bindHold(map);
    fit(map);
    setTiles(map, pref);
    pins = L.layerGroup().addTo(map);
    if (course.total) {
      dot = L.marker(segments[0][0], {
        interactive: false,
        keyboard: false,
        zIndexOffset: 1200,
        icon: L.divIcon({ className: "dotCursor", iconSize: [19, 19] }),
      }).addTo(map);
      map.on("click", (e) => {
        const near = nearest(course, e.latlng);
        if (
          selectedSection.index !== -1 &&
          near.leg.index !== selectedSection.index
        )
          chart(sections[0], near.along / course.total);
        else
          follow(
            (near.along - selectedSection.start) /
              (selectedSection.end - selectedSection.start),
          );
      });
    }
    $("addWaypoint").disabled = !course.total;
    if (sections.length > 2)
      for (const section of sections) {
        const tab = el(
          "button",
          section.index === -1
            ? "All segments"
            : "Segment " + (section.index + 1),
        );
        tab.dataset.index = section.index;
        tab.onclick = () => chart(section);
        $("segmentTabs").append(tab);
      }
    chart(sections[0]);
    renderPoints();
  }
  $("fitTrail").onclick = () => fit(map);
  new ResizeObserver(() => {
    if (map) fit(map);
  }).observe($("trailInset"));
  $("commentForm").onsubmit = async (e) => {
    e.preventDefault();
    const target = current,
      body = val("commentText"),
      btn = e.currentTarget.querySelector("button");
    if (!body || btn.disabled) return;
    btn.disabled = true;
    try {
      await enqueue("garage/" + target.id, {
        trail: target.id,
        kind: "comment",
        text: body,
      });
      if (target.id === current?.id && val("commentText") === body)
        $("commentText").value = "";
    } catch (e) {
      notice(e.message);
    } finally {
      btn.disabled = false;
    }
  };
  function disablePhotoControls() {
    $("photoSave").disabled = checking || saving;
    for (const id of [
      "photoCancel",
      "pointPhoto",
      "pointName",
      "chooseIcon",
      "pointReset",
      "removePoint",
      "removePicture",
    ])
      $(id).disabled = saving;
  }
  function resetPhoto() {
    ++photoVersion;
    editingPoint = null;
    $("deletePoint").close();
    $("iconPicker").close();
    gpsPin = manualPin = placement = selectedFile = null;
    checking = false;
    disablePhotoControls();
    dispose(picker);
    picker = null;
    marker = null;
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = null;
    fieldbookSession.image($("photoPreview"));
    $("photoPreview").hidden = true;
    $("photoForm").reset();
  }
  function place(p, source = "manual") {
    if (!marker || saving) return;
    const pin = L.latLng(p.lat, p.lng).wrap();
    placement = source;
    if (source === "trail") manualPin = null;
    if (source === "manual") {
      moveVersion++;
      manualPin = pin;
    }
    marker.setLatLng(pin);
    if (source === "gps")
      picker.setView(pin, Math.max(15, picker.getZoom()), { animate: false });
    else if (!picker.getBounds().pad(-0.12).contains(pin))
      picker.panTo(pin, { animate: false });
    text("pointCoords", pin.lat.toFixed(6) + ", " + pin.lng.toFixed(6));
    const reset = $("pointReset");
    reset.hidden = source === "trail" && !gpsPin;
    const useGps = gpsPin && source !== "gps";
    reset.textContent = useGps ? "Photo GPS" : "Trail point";
    reset.onclick = () =>
      place(useGps ? gpsPin : editingPoint.origin, useGps ? "gps" : "trail");
    const gap = editingPoint.line.total
      ? nearest(editingPoint.line, pin).gap
      : 0;
    const hint = $("locationHint");
    hint.replaceChildren();
    if (gap > 150)
      hint.append(
        el("strong", shortDistance(gap) + " off trail. ", "offRoute"),
      );
    hint.append("Tap the map or drag the pin to adjust.");
    if (!checking && photoURL) {
      text(
        "photoSource",
        source === "gps"
          ? "Placed using photo GPS"
          : source === "manual"
            ? "Pin placed manually"
            : gpsPin
              ? "Placed at trail point"
              : "No GPS found · Using trail point",
      );
    }
  }
  async function locatePhoto(file) {
    const token = photoVersion,
      edits = moveVersion;
    checking = true;
    disablePhotoControls();
    text("photoSource", "Checking photo GPS…");
    const coords = await waypointLocation(file);
    if (token !== photoVersion || !marker || !$("photoEditor").open) return;
    checking = false;
    disablePhotoControls();
    const outside = coords && Math.abs(coords.lat) > 85.05112878;
    gpsPin = coords && !outside ? L.latLng(coords) : null;
    // A drag or tap during an asynchronous read takes precedence.
    if (gpsPin && edits === moveVersion) place(gpsPin, "gps");
    else if (placement === "manual") place(marker.getLatLng(), "manual");
    else place(editingPoint.origin, "trail");
    if (outside) text("photoSource", "Photo GPS is beyond the map limits");
  }
  function edit(kind, w = null, at = null, r = current, track = segments) {
    if (!ownsTrail(r) || saving) return;
    resetPhoto();
    editKind = kind;
    const point = kind === "waypoint";
    const line = point ? profile(track || [], false) : null;
    const start = w ? L.latLng(w.lat, w.lon) : at || position;
    const snap =
      point && line.total
        ? nearest(line, L.latLng(start.lat, start.lng))
        : null;
    const origin = at || w ? snap?.snap || start : start;
    editingPoint = {
      r,
      w,
      line,
      origin,
      start,
      at,
      actor: state.actor,
      clear: false,
    };
    iconPicker.select(w?.icon || (at ? "location-dot" : "camera"));
    $("pointPhoto").required = !point;
    text("photoName", point ? "Add a photo (optional)" : "Choose a photo");
    text(
      "photoSource",
      point ? "Use the photo’s GPS when available" : "Choose a trail cover",
    );
    $("pointName").value = w?.name || "";
    $("pointLocation").hidden = !point;
    $("pointName").required = point;
    $("removePoint").hidden = !w;
    $("removePicture").hidden = true;
    text("photoIssue", "");
    text(
      "photoTitle",
      !point ? "Trail cover" : w ? "Edit waypoint" : "New waypoint",
    );
    text(
      "photoSave",
      !point ? "Save cover" : w ? "Save changes" : "Save waypoint",
    );
    text(
      "photoPrivacy",
      (point ? "Save to " + r.name + ". " : "") +
        (r.public
          ? "This trail is public."
          : state.links?.some((x) => x.trail === r.id)
            ? "People with your trail link may see this."
            : "") +
        " Photo metadata is removed.",
    );
    const existing = w?.photos?.find(usable);
    if (existing) {
      text("photoName", "Change photo");
      text("photoSource", "Keep the current photo or choose another");
      fieldbookSession.image(
        $("photoPreview"),
        media("waypoints", w, existing) + "?thumb=300x300",
      );
      $("photoPreview").hidden = false;
      $("removePicture").hidden = false;
    }
    $("photoEditor").showModal();
    $("photoEditor").scrollTop = 0;
    if (point) {
      picker = makeMap("pointMap");
      if (!w && !at && r === current) fit(picker);
      else
        picker.setView(
          start,
          Math.max(15, (surface === "browse" ? world : map)?.getZoom() || 15),
          { animate: false },
        );
      setTiles(picker, pref);
      if (track?.length) {
        L.polyline(track, {
          color: "white",
          weight: 8,
          interactive: false,
        }).addTo(picker);
        L.polyline(track, {
          color: "#306beb",
          weight: 4.5,
          interactive: false,
        }).addTo(picker);
      }
      marker = L.marker([start.lat, start.lng], {
        draggable: true,
        autoPan: true,
        title: "Move waypoint",
        icon: L.divIcon({
          className: "newPin",
          html: pointSymbol(iconPicker.value()),
          iconSize: [36, 36],
          iconAnchor: [18, 43],
        }),
      }).addTo(picker);
      place(start, w || at ? "manual" : "trail");
      marker.on("dragstart", () => {
        moveVersion++;
      });
      picker.on("click", (e) => place(e.latlng));
      marker.on("dragend", () => place(marker.getLatLng()));
    }
  }
  $("removePicture").onclick = () => {
    const context = editingPoint;
    if (!context || saving) return;
    context.clear = !!context.w?.photos?.length;
    $("pointPhoto").value = "";
    $("pointPhoto").onchange();
    $("removePicture").hidden = true;
    text("photoName", "Add a photo (optional)");
    text(
      "photoSource",
      context.clear
        ? "Photo will be removed on save"
        : "Use the photo’s GPS when available",
    );
  };
  $("removePoint").onclick = () => {
    if (!editingPoint?.w || saving) return;
    text(
      "deleteText",
      "Remove “" +
        (editingPoint.w.name || "Waypoint") +
        "” and its photo from " +
        editingPoint.r.name +
        "? The original GPX stays unchanged.",
    );
    $("deletePoint").showModal();
  };
  $("keepPoint").onclick = () => $("deletePoint").close();
  $("confirmDelete").onclick = () => {
    $("deletePoint").close();
    savePoint(true);
  };
  $("coverButton").onclick = () => edit("cover");
  $("addWaypoint").onclick = () => edit("waypoint");
  $("photoCancel").onclick = () => $("photoEditor").close();
  $("photoEditor").onclose = resetPhoto;
  $("photoEditor").oncancel = (e) => {
    if (saving) e.preventDefault();
  };
  function previewIssue() {
    return navigator.onLine
      ? "This browser can’t read the photo. Try JPEG or PNG."
      : "Can’t open this photo offline. Keep this window open to retry the preview when you reconnect, then tap Save.";
  }
  window.addEventListener("online", () => {
    if ($("photoEditor").open && photoURL && $("photoPreview").hidden)
      $("pointPhoto").onchange();
  });
  $("pointPhoto").onchange = () => {
    ++photoVersion;
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = null;
    const file = $("pointPhoto").files[0],
      preview = $("photoPreview");
    fieldbookSession.image(preview);
    preview.hidden = true;
    text("photoIssue", "");
    checking = false;
    disablePhotoControls();
    gpsPin = null;
    const retry = selectedFile === file;
    selectedFile = file;
    if (marker && placement === "gps")
      place(manualPin || editingPoint.origin, manualPin ? "manual" : "trail");
    text("photoName", marker ? "Add a photo (optional)" : "Choose a photo");
    text(
      "photoSource",
      marker ? "Use the photo’s GPS when available" : "Choose a trail cover",
    );
    if (!file) return;
    if (
      !/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type) ||
      file.size > 24000000
    ) {
      text(
        "photoIssue",
        "Select a photo under 24 MB in a supported image format.",
      );
      $("pointPhoto").value = "";
      return;
    }
    $("removePicture").hidden = !marker;
    text("photoName", file.name || "Selected photo");
    text("photoSource", "Tap to change photo");
    preview.onload = () => {
      preview.hidden = false;
    };
    preview.onerror = () => {
      if (photoURL) text("photoIssue", previewIssue());
    };
    preview.src = photoURL = URL.createObjectURL(file);
    if (marker) {
      if (retry && placement === "manual") place(marker.getLatLng());
      else locatePhoto(file);
    }
  };
  // Store only decoded pixels. A camera file may contain a GPS tag that
  // differs from the location the driver explicitly selected on the map.
  async function photoFile() {
    const image = $("photoPreview");
    await image.decode().catch(() => {
      throw Error(previewIssue());
    });
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      1,
      2048 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    // In offline WebKit even FileReader on a fresh canvas Blob can fail.
    // Encode the bounded canvas directly and keep the resulting bytes for retries.
    const jpeg = canvas.toDataURL("image/jpeg", 0.9);
    if (!jpeg.startsWith("data:image/jpeg;base64,"))
      throw Error("Try a smaller photo.");
    const base64 = jpeg.slice(jpeg.indexOf(",") + 1);
    if (base64.length > 16000000) throw Error("Try a smaller photo.");
    let bytes;
    if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(base64).buffer;
    else {
      const binary = atob(base64);
      const result = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i);
      bytes = result.buffer;
    }
    const file = new File([bytes], "photo.jpg", { type: "image/jpeg" });
    snapshots.set(file, Promise.resolve(bytes));
    return file;
  }
  $("photoForm").onsubmit = (e) => {
    e.preventDefault();
    savePoint(false);
  };
  async function savePoint(remove) {
    const context = editingPoint;
    if (
      checking ||
      saving ||
      !context ||
      context.actor !== state.actor ||
      !ownsTrail(context.r) ||
      (remove && !context.w)
    )
      return;
    const { r: target, w, line } = context;
    saving = true;
    marker?.dragging.disable();
    disablePhotoControls();
    try {
      const fields = {
        kind: remove ? "waypointDelete" : w ? "waypointEdit" : editKind,
        trail: target.id,
      };
      if (w) {
        if (w.source) fields.source = w.source;
        else Object.assign(fields, { target: w.id, revision: w.updated });
      }
      if (!remove && editKind === "waypoint") {
        const p = marker.getLatLng();
        if (!val("pointName")) throw Error("Give the waypoint a name.");
        const near = line.total
          ? nearest(line, p, w?.distance_from_start ?? position?.distance)
          : null;
        Object.assign(fields, {
          lat: String(p.lat),
          lon: String(p.lng),
          distance_from_start: String(near?.along || 0),
          icon: iconPicker.value(),
          text: val("pointName"),
        });
        if (context.clear) fields.clearPhoto = "true";
      }
      if (!remove && (editKind === "cover" || $("pointPhoto").files.length))
        fields.photos = await photoFile();
      if (context !== editingPoint || context.actor !== state.actor) return;
      if (
        w &&
        (await pendingJobs(state.actor)).some(
          (j) =>
            j.fields.trail === target.id &&
            (w.source
              ? j.fields.source === w.source
              : j.fields.target === w.id),
        )
      )
        throw Error(
          "A change to this waypoint is pending. Sync it before making another change.",
        );
      await enqueue("garage/" + target.id, fields);
      $("photoEditor").close();
      if (surface === "revise") planEdit.feedback();
    } catch (error) {
      text("photoIssue", error.message);
    } finally {
      saving = false;
      marker?.dragging.enable();
      disablePhotoControls();
    }
  }
  return {
    open,
    close,
    notice,
    refresh: refreshPage,
    canEdit(r) {
      return (
        surface === "trailPage" && current === r && !!r?.gpx && ownsTrail(r)
      );
    },
    cover,
    coverSource,
    renderComments,
    usable,
    enlarge,
    trailSummary,
    elapsed,
    height,
    addMapPhotos,
    edit,
    pointsFor,
    bindHold,
    units() {
      if (map) {
        chart(selectedSection, ratio, false);
        renderPoints();
      }
    },
    layer() {
      if (map) setTiles(map, pref);
    },
  };
}
