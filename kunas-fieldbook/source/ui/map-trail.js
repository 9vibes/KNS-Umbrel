"use strict";

// Selection is a preview. A segment focus never changes the course used by navigation.
function setupMapTrail() {
  const sheet = $("sheet"),
    list = $("mapSegments"),
    panel = $("trailStats");
  let target = null,
    index = -1,
    highlight = null;
  const text = (id, value) => ($(id).textContent = value);
  function el(tag, label) {
    const e = document.createElement(tag);
    if (label != null) e.textContent = label;
    return e;
  }
  function clearFocus() {
    highlight?.remove();
    highlight = null;
    index = -1;
    guideLayer?.eachLayer((layer) => {
      if (layer instanceof L.Polyline) layer.setStyle({ opacity: 1 });
    });
  }
  function clear() {
    clearFocus();
    target = null;
    routing.hideTime("mapTime");
    clearCursor();
    section = null;
    sections = [];
    layout();
    sheet.classList.remove("peek");
    const cover = $("mapCover");
    cover.hidden = true;
    fieldbookSession.image(cover);
    text("mapPlace", "");
    $("mapPlace").removeAttribute("title");
    $("atlasTitle").removeAttribute("title");
    list.replaceChildren();
    $("mapPins").replaceChildren();
    text("mapNotes", "");
    for (const id of ["mapLogs", "mapFacts", "mapComments", "mapGraph"])
      $(id).replaceChildren();
  }
  // Respect the actual visible area on a phone, in landscape and with a folded panel.
  function fit(item) {
    if (!target || item !== target || !item.course.total) return false;
    const bounds = L.latLngBounds(
      index < 0 ? item.course.ordered : item.course.ordered[index],
    );
    if (!bounds.isValid()) return false;
    world.invalidateSize();
    const size = world.getSize(),
      box = world.getContainer().getBoundingClientRect(),
      side = hasSidePanel(),
      edges = compass.controlEdges(box);
    const left = side
      ? sheet.getBoundingClientRect().right - box.left + 24
      : Math.min(36, size.x * 0.09);
    const right = side
      ? box.right - edges.right + 30
      : Math.min(76, size.x * 0.21);
    const bottom = side
      ? Math.max(38, box.bottom - edges.bottom + 30)
      : Math.min(
          box.bottom - sheet.getBoundingClientRect().top + 26,
          Math.max(30, size.y - 152),
        );
    compass.fit(bounds, {
      animate: false,
      maxZoom: 17,
      paddingTopLeft: [left, Math.min(107, size.y * 0.31)],
      paddingBottomRight: [Math.min(right, size.x - 135), bottom],
    });
    return true;
  }
  function selectedButton() {
    for (const button of list.children)
      button.setAttribute(
        "aria-pressed",
        String(+button.dataset.part === index),
      );
    $("wholeTrail").disabled = index < 0;
  }
  function focus(part) {
    if (!target) return;
    compass.detach();
    const next = index === part ? -1 : part;
    clearFocus();
    if (next >= 0) {
      index = next;
      guideLayer.eachLayer((layer) => {
        if (layer instanceof L.Polyline) layer.setStyle({ opacity: 0.27 });
      });
      const line = target.course.ordered[index];
      highlight = L.layerGroup().addTo(world);
      for (const [color, weight] of [
        ["white", 10],
        ["#326bf6", 6],
      ])
        L.polyline(line, { color, weight, interactive: false }).addTo(
          highlight,
        );
      for (const pt of [line[0], line.at(-1)])
        L.circleMarker(pt, {
          color: "white",
          weight: 2,
          radius: 6,
          fillOpacity: 1,
          fillColor: "#326bf6",
          interactive: false,
        }).addTo(highlight);
    }
    selectedButton();
    setProfile();
    fit(target);
  }
  $("wholeTrail").onclick = () => focus(-1);
  let frame = 0;
  function refit() {
    if (!target) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (target && !compass.following()) fit(target);
    });
  }
  $("foldSheet").addEventListener("click", refit);
  window.addEventListener("resize", refit);
  // The same gap-aware profile as Trail details, scaled to a row.
  function spark(section) {
    const ns = "http://www.w3.org/2000/svg";
    const graph = document.createElementNS(ns, "svg");
    graph.setAttribute("viewBox", "0 0 1000 160");
    graph.setAttribute("preserveAspectRatio", "none");
    graph.setAttribute("aria-hidden", "true");
    const { line, area, breaks } = elevationPaths(section);
    for (const [d, fill] of [
      [area, true],
      [line, false],
    ]) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", fill ? "currentColor" : "none");
      path.setAttribute("stroke", fill ? "none" : "currentColor");
      path.setAttribute("stroke-width", "1.6");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      if (fill) path.setAttribute("opacity", ".12");
      graph.append(path);
    }
    if (breaks) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", breaks);
      path.setAttribute("stroke", "var(--muted)");
      path.setAttribute("stroke-dasharray", "3 4");
      path.setAttribute("opacity", ".55");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      graph.append(path);
    }
    return graph;
  }
  // Reparent a single list when the viewport changes. A phone has one scroll
  // surface, while a wide screen can scroll the two cards independently.
  const routePanel = $("mapRoutePanel"),
    routeParts = $("mapRouteParts");
  const wide = matchMedia("(min-width: 1024px) and (min-height: 541px)");
  function layout() {
    const separate = wide.matches && !!target;
    if (separate && routeParts.parentElement !== routePanel)
      routePanel.append(routeParts);
    if (!separate && routeParts.parentElement !== panel)
      panel.insertBefore(routeParts, $("mapJournal"));
    const folded = sheet.classList.contains("folded");
    // Keep the toolbar in the same orientation when folding the cards.
    $("mapDock").classList.toggle("horizontal", separate);
    routePanel.hidden = !separate || folded;
    if (folded) clearCursor();
  }
  wide.addEventListener("change", () => {
    layout();
    refit();
  });

  const scrub = $("mapScrub"),
    cursor = $("mapCursor");
  let section = null,
    dot = null,
    sections = [];
  const number = (i) => (reverse ? target.course.ordered.length - i : i + 1);
  function clearCursor() {
    dot?.remove();
    dot = null;
    cursor.hidden = true;
  }
  function setProfile(keep = false) {
    const active = keep && !!dot;
    clearCursor();
    section = sections.find((s) => s.index === index);
    const graph = $("mapGraph");
    graph.replaceChildren();
    $("mapAltitude").hidden = !section?.legs.length;
    if (!section?.legs.length) return;
    text(
      "mapProfileTitle",
      index < 0 ? "Elevation" : "Segment " + number(index),
    );
    const hasHeight = !!section.pairs;
    if (hasHeight) graph.append(spark(section));
    else graph.append(el("span", "No elevation data"));
    text("mapLow", hasHeight ? "Low " + trailView.height(section.low) : "");
    text("mapPeak", hasHeight ? "High " + trailView.height(section.high) : "");
    if (!keep) scrub.value = 0;
    readProfile(active);
  }
  function readProfile(show) {
    if (!section) return;
    const f = Number(scrub.value) / 1000,
      p = pointAlong(section, f);
    if (!p) return;
    const label =
      measure(p.distance / 1000) +
      (Number.isFinite(p.h) ? " · " + trailView.height(p.h) : "");
    text("mapReading", label);
    scrub.setAttribute(
      "aria-valuetext",
      "Segment " + number(p.index) + ", " + label,
    );
    if (!show) return;
    cursor.hidden = false;
    cursor.style.left = f * 100 + "%";
    cursor.style.setProperty("--height", elevationY(section, p.h) / 1.6 + "%");
    const at = L.latLng(p.lat, p.lng);
    if (!dot)
      dot = L.marker(at, {
        keyboard: false,
        interactive: false,
        zIndexOffset: 1300,
        icon: L.divIcon({ className: "dotCursor", iconSize: [17, 17] }),
      }).addTo(world);
    else dot.setLatLng(at);
    // Keep the marker in the exposed part of a panned or zoomed map.
    if (compass.following()) return;
    const point = world.latLngToContainerPoint(at),
      box = world.getContainer().getBoundingClientRect(),
      card = sheet.getBoundingClientRect(),
      side = hasSidePanel(),
      edges = compass.controlEdges(box),
      x = point.x + box.left,
      y = point.y + box.top;
    if (
      x < (side ? card.right : box.left) + 12 ||
      x > edges.right - 12 ||
      y < $("mapSearch").getBoundingClientRect().bottom + 10 ||
      y > (side ? edges.bottom : card.top) - 16
    )
      compass.place(at, world.getZoom());
  }
  scrub.oninput = () => readProfile(true);
  scrub.onpointermove = (e) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const b = scrub.getBoundingClientRect();
    scrub.value = Math.round(((e.clientX - b.left) / b.width) * 1000);
    readProfile(true);
  };
  scrub.onclick = () => readProfile(true);
  function hasSidePanel() {
    return (
      getComputedStyle(sheet).getPropertyValue("--side-panel").trim() === "1"
    );
  }

  function journal(item, facts, surfaces) {
    const { r, course } = item,
      meta = activity(r);
    const notes = [],
      details = $("mapFacts");
    details.replaceChildren();
    function row(key, value) {
      if (value) details.append(el("dt", key), el("dd", value));
    }
    row(
      "Source",
      item.log
        ? "Drive recording"
        : meta.recorded
          ? "GPS recording"
          : meta.promoted
            ? "From drive"
            : meta.drawn
              ? "Drawn route"
              : "Imported GPX",
    );
    if (r.created)
      row("Saved", new Date(r.created.replace(" ", "T")).toLocaleDateString());
    if (facts.rating && facts.rating !== facts.difficulty)
      row("Rating", facts.rating);
    row("Location", facts.label);
    const start = course.legs[0]?.a,
      end = course.legs.at(-1)?.b;
    const coords = (point) =>
      point.lat.toFixed(5) + ", " + point.lng.toFixed(5);
    if (start) {
      row("Start", coords(start));
      row("Finish", coords(end));
    }
    let surface = "",
      clearance = "";
    for (const [i, line] of trailText(r.description).split(/\r?\n/).entries()) {
      if (
        !i &&
        /^(Imported GPX|Recorded GPS|From drive|Drawn route)$/.test(line)
      )
        continue;
      const road = line.match(
          /^Segment (\d+) • (Sand|Rock|Mud|Gravel|Mixed|Unknown)$/,
        ),
        grade = line.match(
          /^Difficulty (?:\d+\/10|unknown) • Clearance (unknown|[\d.]+ in)$/,
        ),
        access = line.match(
          /^Access: (.*) • (date unknown|\d{4}-\d{2}-\d{2})$/,
        );
      if (road) {
        if (!surface) surface = road[2];
        surfaces.set(Number(road[1]), road[2]);
      } else if (grade) clearance = grade[1];
      else if (access) {
        row("Access", access[1] === "unverified" ? "Unverified" : access[1]);
        if (access[2] !== "date unknown") row("Verified on", access[2]);
      } else if (!/^Drivetrain: (Unknown|4WD|AWD|2WD|4x4|4x2)$/i.test(line))
        notes.push(line);
    }
    text("trailSurface", surface || "—");
    text("mapDrive", facts.drive === "—" ? "Unknown" : facts.drive);
    text(
      "mapClearance",
      clearance === "unknown" ? "Unknown" : clearance || "—",
    );
    text("mapNotes", notes.join("\n").trim());
    trailView.renderComments(r, $("mapComments"), $("mapCommentCount"));
    const logs = $("mapLogs");
    logs.replaceChildren();
    text("mapLogTitle", meta.recorded ? "GPS recording" : "Trail log");
    $("mapManage").hidden = !ownsTrail(r);
    text("mapManage", meta.recorded ? "Drive details" : "Log & sharing");
    const count = meta.rides.length + meta.logs.length;
    text("mapLogCount", meta.recorded ? "" : count);
    if (meta.recorded)
      logs.append(
        el(
          "p",
          r.promotedTrail
            ? "Saved in Trails"
            : "Open drive details to promote this recording to a trail.",
        ),
      );
    else if (!count) logs.append(el("p", "No entries yet."));
    for (const d of meta.rides) {
      const entry = el("article");
      const view = el("button", "View drive");
      view.type = "button";
      view.onclick = () => trailView.open(d, "drives");
      entry.append(
        el("b", (d.date || d.created).slice(0, 10)),
        el("p", d.name),
        view,
      );
      logs.append(entry);
    }
    for (const log of meta.logs) {
      const entry = el("article"),
        date = log.date.slice(0, 10);
      entry.append(
        el("b", date),
        el("p", trailText(log.text) || "Trail entry"),
      );
      for (const file of (log.photos || []).filter(trailView.usable)) {
        const url = media("summit_logs", log, file),
          photo = el("button");
        photo.type = "button";
        photo.append(image(url, "Drive · " + date));
        photo.onclick = () => trailView.enlarge(url, "Drive · " + date);
        entry.append(photo);
      }
      if (log.gpx) {
        const view = el("button", "View recording");
        view.type = "button";
        view.onclick = () => reviewTrail(r, "drives", log);
        entry.append(view);
      }
      logs.append(entry);
    }
  }
  $("mapManage").onclick = () =>
    recordedDrive(target.r)
      ? trailView.open(target.r, "atlasNav")
      : reviewTrail(target.r, "atlasNav");
  $("mapComment").onclick = async () => {
    const r = target.r;
    await trailView.open(r, "atlasNav");
    if (surface === "trailPage" && $("trailName").textContent === r.name)
      $("commentText").focus();
  };
  function image(url, alt) {
    const img = new Image();
    img.alt = alt;
    img.loading = "lazy";
    fieldbookSession.image(img, url + "?thumb=600x0");
    img.onerror = () => img.remove();
    return img;
  }
  function renderPins(item) {
    const { r, segs, course } = item;
    const pins = $("mapPins"),
      points = trailView.pointsFor(r, segs);
    pins.replaceChildren();
    text("mapPointCount", points.length);
    $("mapAddPoint").hidden = !ownsTrail(r) || !course.total || !!item.log;
    if (!points.length)
      pins.append(
        el(
          "p",
          !$("mapAddPoint").hidden
            ? "Press and hold the map to add a waypoint."
            : "No waypoints saved.",
        ),
      );
    // Sort by distance in the current direction without changing the saved
    // distance or relying on Leaflet's internal layer order.
    const entries = points
      .map((w) => {
        const pos = L.latLng(w.lat, w.lon);
        const hint = w.distance_from_start;
        const along = course.total
          ? nearest(
              course,
              pos,
              reverse && Number.isFinite(hint) ? course.total - hint : hint,
            ).along
          : null;
        return { w, pos, along };
      })
      .sort((a, b) => a.along - b.along);
    for (const { w, pos, along } of entries) {
      const name = w.name || "Waypoint",
        card = el("div");
      card.className = "mapPinCard";
      const edit = ownsTrail(r)
        ? () => trailView.edit("waypoint", w, null, r, segs)
        : null;
      const photos = (w.photos || []).filter(trailView.usable);
      const jump = () => {
        compass.detach();
        compass.place(pos, world.getZoom());
      };
      const entry = el("button"),
        label = el("span", name);
      entry.type = "button";
      if (Number.isFinite(along))
        label.append(el("small", measure(along / 1000) + " from start"));
      entry.append(pointSymbol(w.icon), label, el("b", "›"));
      entry.onclick = () => {
        jump();
        if (photos.length)
          trailView.enlarge(media("waypoints", w, photos[0]), name, edit);
        else edit?.();
      };
      card.append(entry);
      for (const file of photos) {
        const photo = el("button"),
          url = media("waypoints", w, file);
        photo.type = "button";
        photo.className = "mapPinPhoto";
        photo.setAttribute("aria-label", "Open photo · " + name);
        const img = image(url, name);
        img.onerror = () => photo.remove();
        photo.append(img);
        photo.onclick = () => {
          jump();
          trailView.enlarge(url, name, edit);
        };
        card.append(photo);
      }
      pins.append(card);
    }
  }
  $("mapAddPoint").onclick = () => {
    if (!section) return;
    const at = pointAlong(section, Number(scrub.value) / 1000);
    if (at)
      trailView.edit(
        "waypoint",
        null,
        L.latLng(at.lat, at.lng),
        target.r,
        target.segs,
      );
  };

  function render(item) {
    const { r, course, segs, log } = item;
    const same = target === item && item.shownCourse === course;
    const scroll = same ? panel.scrollTop : 0,
      rightScroll = same ? routePanel.scrollTop : 0;
    if (!same) clearFocus();
    item.shownCourse = course;
    target = item;
    sheet.classList.add("peek");
    layout();
    const facts = trailView.trailSummary(r),
      src = trailView.coverSource(r),
      cover = $("mapCover");
    if (src) {
      cover.onerror = () => {
        cover.hidden = true;
      };
      if (!fieldbookSession.matches(cover, src)) {
        cover.hidden = false;
        fieldbookSession.image(cover, src);
      }
    } else {
      cover.hidden = true;
      fieldbookSession.image(cover);
    }
    text("mapPlace", facts.label);
    $("mapPlace").title = facts.label;
    $("atlasTitle").title = r.name;
    sections = elevationSections(course);
    const [whole, ...parts] = sections;
    const height = trailView.height;
    text("trailLength", course.total ? measure(course.total / 1000) : "—");
    text("trailGrade", facts.difficulty);
    $("trailGrade").title = facts.rating || "No difficulty rating";
    routing.showTime(
      "mapTime",
      log ? segs.duration : r.duration,
      log || recordedDrive(r) ? null : course,
    );
    text("mapUp", height(whole.pairs ? whole.up : null));
    text("mapDown", height(whole.pairs ? whole.down : null));
    text("mapHigh", height(whole.high));
    const surfaces = new Map();
    journal(item, facts, surfaces);
    setProfile(same);
    text("mapSegmentCount", parts.length);
    $("segmentHeader").hidden = !parts.length;
    $("wholeTrail").hidden = parts.length <= 1;
    list.replaceChildren();
    for (const part of parts) {
      const button = el("button");
      button.type = "button";
      button.dataset.part = part.index;
      const title = el("span", "Segment " + number(part.index)),
        length = measure((part.end - part.start) / 1000);
      if (part.pairs)
        title.append(
          el("small", "↑ " + height(part.up) + "   ↓ " + height(part.down)),
        );
      button.append(title);
      if (part.pairs) button.append(spark(part));
      const value = el("b", length);
      const surface = surfaces.get(number(part.index));
      if (surface && surface !== "Unknown") value.append(el("small", surface));
      button.append(value);
      button.onclick = () => focus(part.index);
      list.append(button);
    }
    selectedButton();
    $("mapEstimate").hidden = !(segs.estimated || segs.terrainFailed);
    text(
      "mapEstimate",
      segs.estimated === "detail"
        ? "Estimated elevation · Mapzen"
        : segs.terrainFailed
          ? "Terrain unavailable"
          : "Estimated elevation · NOAA ETOPO1 · coarse terrain",
    );
    renderPins(item);
    panel.scrollTop = scroll;
    routePanel.scrollTop = rightScroll;
  }
  return { render, fit, clear, layout };
}
