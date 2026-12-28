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
    sheet.classList.remove("peek");
    const cover = $("mapCover");
    cover.hidden = true;
    cover.removeAttribute("src");
    text("mapPlace", "");
    $("mapPlace").removeAttribute("title");
    $("atlasTitle").removeAttribute("title");
    list.replaceChildren();
    $("mapPins").replaceChildren();
    text("mapNotes", "");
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
      side =
        getComputedStyle(sheet).getPropertyValue("--side-panel").trim() === "1";
    const left = side
      ? sheet.getBoundingClientRect().right - box.left + 24
      : Math.min(36, size.x * 0.09);
    const right = Math.min(side ? 132 : 76, Math.max(48, size.x - left - 120));
    const bottom = side
      ? 38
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
    const { line, area } = elevationPaths(section);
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
    return graph;
  }
  function render(item) {
    const { r, course, segs, log } = item;
    const same = target === item && item.shownCourse === course;
    const scroll = same ? panel.scrollTop : 0;
    if (!same) clearFocus();
    item.shownCourse = course;
    target = item;
    sheet.classList.add("peek");
    const facts = trailView.trailSummary(r),
      notes = r.description || "",
      src = trailView.coverSource(r),
      cover = $("mapCover");
    if (src) {
      cover.onerror = () => {
        cover.hidden = true;
      };
      if (cover.getAttribute("src") !== src) {
        cover.hidden = false;
        cover.src = src;
      }
    } else {
      cover.hidden = true;
      cover.removeAttribute("src");
    }
    text("mapPlace", facts.label);
    $("mapPlace").title = facts.label;
    $("atlasTitle").title = r.name;
    const [whole, ...parts] = elevationSections(course);
    const height = trailView.height;
    text("trailLength", course.total ? measure(course.total / 1000) : "—");
    text("trailGrade", facts.difficulty);
    $("trailGrade").title = facts.rating || "No difficulty rating";
    text("mapTime", log ? "—" : facts.time);
    text("mapUp", height(whole.pairs ? whole.up : null));
    text("mapDown", height(whole.pairs ? whole.down : null));
    text("mapHigh", height(whole.high));
    const surface = notes.match(/^Segment \d+ • ([^\n•]+)/m)?.[1].trim();
    const clearance = notes.match(/Clearance ([\d.]+ in)/)?.[1];
    text("trailSurface", surface && surface !== "Unknown" ? surface : "");
    text("mapDrive", facts.drive === "—" ? "" : facts.drive);
    text("mapClearance", clearance ? clearance + " clearance" : "");
    text("mapSegmentCount", parts.length);
    $("segmentHeader").hidden = !parts.length;
    $("wholeTrail").hidden = parts.length <= 1;
    list.replaceChildren();
    for (const part of parts) {
      const button = el("button"),
        number = reverse ? course.ordered.length - part.index : part.index + 1;
      button.type = "button";
      button.dataset.part = part.index;
      const title = el("span", "Segment " + number),
        length = measure((part.end - part.start) / 1000);
      if (part.pairs)
        title.append(
          el("small", "↑ " + height(part.up) + "   ↓ " + height(part.down)),
        );
      button.append(title);
      if (part.pairs) button.append(spark(part));
      button.append(el("b", length));
      button.onclick = () => focus(part.index);
      list.append(button);
    }
    selectedButton();
    $("mapEstimate").hidden = !segs.estimated;
    text(
      "mapEstimate",
      segs.estimated === "detail"
        ? "Estimated elevation · Mapzen"
        : "Estimated elevation · NOAA ETOPO1",
    );
    const pins = $("mapPins"),
      waypoints = trailView.pointsFor(r, segs);
    pins.replaceChildren();
    $("mapStops").hidden = !waypoints.length;
    text("mapPointCount", waypoints.length);
    for (const [i, w] of waypoints.entries()) {
      const btn = el("button");
      btn.type = "button";
      const photo = w.photos?.[0];
      if (photo) {
        const thumb = new Image();
        thumb.alt = "";
        thumb.loading = "lazy";
        thumb.src = media("waypoints", w, photo) + "?thumb=300x300";
        thumb.onerror = () => thumb.replaceWith(pointSymbol(w.icon));
        btn.append(thumb);
      } else btn.append(pointSymbol(w.icon));
      btn.append(el("span", w.name || "Waypoint"), el("b", "›"));
      btn.onclick = () => waypointLayer.getLayers()[i]?.fire("click");
      pins.append(btn);
    }
    text(
      "mapNotes",
      notes
        .split(/\r?\n/)
        .filter(
          (v) =>
            !/^(Imported GPX$|Recorded GPS$|Drawn route$|Difficulty |Drivetrain:|Segment \d+ • )/.test(
              v,
            ),
        )
        .join("\n")
        .replace("Access: unverified • date unknown", "Access unverified"),
    );
    panel.scrollTop = scroll;
  }
  return { render, fit, clear };
}
