"use strict";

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
  function enlarge(src, title) {
    $("large").src = src;
    $("large").alt = title;
    text("caption", title);
    $("picture").showModal();
  }
  function makeImage(src, alt) {
    const image = new Image();
    image.alt = alt;
    image.loading = "lazy";
    image.src = src;
    return image;
  }
  function thumbnail(src, w) {
    const wrap = el("span", null, "waypointImage");
    wrap.append(makeImage(src + "?thumb=300x300", w.name), pointSymbol(w.icon));
    return wrap;
  }
  function addMapPhotos(r, group, choose) {
    for (const w of photoPoints(r)) {
      const url = media("waypoints", w, w.photos.find(usable));
      const image = thumbnail(url, w);
      const pin = L.marker([w.lat, w.lon], {
        title: w.name,
        alt: w.name,
        riseOnHover: true,
        icon: L.divIcon({
          html: image,
          className: "photoPin",
          iconSize: [39, 39],
          iconAnchor: [19, 46],
        }),
      }).addTo(group);
      pin.on("click", () => {
        if (choose) choose(w);
        enlarge(url, w.name);
      });
    }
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
      for (const w of photoPoints(current)) bounds.extend([w.lat, w.lon]);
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
    const points = (state.waypoints || []).filter(
      (w) => w.trail === current.id,
    );
    for (const w of segments.waypoints || []) {
      if (
        points.some(
          (v) =>
            Math.abs(v.lat - w.lat) < 0.000001 &&
            Math.abs(v.lon - w.lon) < 0.000001,
        )
      )
        continue;
      const near = course.total
        ? nearest(course, L.latLng(w.lat, w.lon))
        : null;
      points.push({ ...w, distance_from_start: near?.along });
    }
    text("pointCount", points.length);
    if (!points.length)
      list.append(
        el(
          "p",
          "Select a spot on the elevation chart, then add a photo to mark it on the map.",
        ),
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
      row.append(src ? thumbnail(src, w) : el("i", i + 1), label);
      const move = () => {
        jump(w);
        if (!map.getBounds().contains([w.lat, w.lon]))
          map.panTo([w.lat, w.lon]);
      };
      row.onclick = () => {
        move();
        if (src) enlarge(src, title);
        else {
          $("trailInset").scrollIntoView({ block: "center" });
          L.popup()
            .setLatLng([w.lat, w.lon])
            .setContent(el("b", title))
            .openOn(map);
        }
      };
      if (!src)
        L.circleMarker([w.lat, w.lon], {
          radius: 5,
          fillColor: "#15171c",
          fillOpacity: 1,
          color: "#fff",
          weight: 2,
          bubblingMouseEvents: false,
        })
          .addTo(pins)
          .bindTooltip(el("span", title))
          .on("click", () => row.click());
      list.append(row);
    });
  }
  function refreshPage() {
    if (!current) return;
    const r = state.routes?.find((v) => v.id === current.id);
    if (!r) {
      showPage("library");
      return;
    }
    current = r;
    const photo = cover(r);
    const fallback = photoPoints(r)[0],
      coverImg = $("trailCover");
    const src = photo
      ? media("trails", r, photo)
      : fallback
        ? media("waypoints", fallback, fallback.photos.find(usable))
        : null;
    text("coverLabel", photo ? "Change cover" : "Add cover");
    coverImg.hidden = !src;
    if (src) {
      coverImg.onerror = () => {
        coverImg.hidden = true;
      };
      if (coverImg.getAttribute("src") !== src) coverImg.src = src;
    } else coverImg.removeAttribute("src");
    text("trailNotes", r.description || "No trail conditions recorded.");
    const list = $("commentList");
    list.replaceChildren();
    const comments = (state.comments || []).filter(
      (c) => c.trail === current.id,
    );
    text("commentCount", comments.length);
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
      line.append(head, el("p", c.text));
      list.append(line);
    }
    if (pins) renderPoints();
  }
  function close() {
    generation++;
    current = null;
    dispose(map);
    map = null;
    pins = null;
    dot = null;
    position = null;
    drawLayer = null;
    selectedSection = null;
    $("photoEditor").close();
    $("trailCover").removeAttribute("src");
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
    switchScreen("library", "trailPage");
    const token = ++generation;
    current = r;
    $("trailPage").scrollTop = 0;
    text("trailName", r.name);
    $("trailName").focus({ preventScroll: true });
    text(
      "trailMeta",
      (r.public ? "Public" : "Private") +
        " · " +
        (activity(r).recorded
          ? "GPS recording"
          : activity(r).drawn
            ? "Drawn route"
            : "Imported GPX"),
    );
    $("trailBack").lastChild.textContent =
      origin === "home" ? "Home" : origin === "atlasNav" ? "Map" : "Trails";
    $("trailBack").onclick = () =>
      origin === "atlasNav" ? openTrail(current) : showPage(origin);
    $("trailFull").onclick = () => openTrail(current);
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
    course = profile(segments, false);
    sections = elevationSections(course);
    map = makeMap("trailInset");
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
    ])
      $(id).disabled = saving;
  }
  function resetPhoto() {
    ++photoVersion;
    $("iconPicker").close();
    gpsPin = manualPin = placement = selectedFile = null;
    checking = false;
    disablePhotoControls();
    dispose(picker);
    picker = null;
    marker = null;
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = null;
    $("photoPreview").removeAttribute("src");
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
      place(useGps ? gpsPin : position, useGps ? "gps" : "trail");
    const { gap } = nearest(course, pin);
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
    else place(position, "trail");
    if (outside) text("photoSource", "Photo GPS is beyond the map limits");
  }
  function edit(kind) {
    resetPhoto();
    editKind = kind;
    const point = kind === "waypoint";
    iconPicker.select("camera");
    text("photoName", "Choose a photo");
    text(
      "photoSource",
      point ? "Use the photo’s GPS when available" : "Choose a trail cover",
    );
    $("pointLocation").hidden = !point;
    $("pointName").required = point;
    text("photoIssue", "");
    text("photoTitle", point ? "Photo waypoint" : "Trail cover");
    text("photoSave", point ? "Save waypoint" : "Save cover");
    text(
      "photoPrivacy",
      (point
        ? "Fieldbook saves your pin and removes photo metadata. "
        : "Fieldbook removes photo metadata. ") +
        (current.public
          ? "This trail is public."
          : state.links?.some((x) => x.trail === current.id)
            ? "Anyone with your trail link may see this photo."
            : "Photos follow this trail’s sharing settings."),
    );
    $("photoEditor").showModal();
    $("photoEditor").scrollTop = 0;
    if (point) {
      picker = makeMap("pointMap");
      fit(picker);
      setTiles(picker, pref);
      lines(picker, selectedSection.index);
      marker = L.marker([position.lat, position.lng], {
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
      place(marker.getLatLng(), "trail");
      marker.on("dragstart", () => {
        moveVersion++;
      });
      picker.on("click", (e) => place(e.latlng));
      marker.on("dragend", () => place(marker.getLatLng()));
    }
  }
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
    preview.removeAttribute("src");
    preview.hidden = true;
    text("photoIssue", "");
    checking = false;
    disablePhotoControls();
    gpsPin = null;
    const retry = selectedFile === file;
    selectedFile = file;
    if (marker && placement === "gps")
      place(manualPin || position, manualPin ? "manual" : "trail");
    text("photoName", "Choose a photo");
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
  $("photoForm").onsubmit = async (e) => {
    e.preventDefault();
    const target = current,
      kind = editKind,
      btn = $("photoSave");
    if (btn.disabled || !target) return;
    saving = true;
    marker?.dragging.disable();
    disablePhotoControls();
    try {
      const fields = { kind, trail: target.id };
      if (kind === "waypoint") {
        const p = marker.getLatLng();
        if (!val("pointName")) throw Error("Give the waypoint a name.");
        const near = nearest(course, p, position.distance);
        Object.assign(fields, {
          lat: String(p.lat),
          lon: String(p.lng),
          distance_from_start: String(near.along),
          icon: iconPicker.value(),
          text: val("pointName"),
        });
      }
      fields.photos = await photoFile();
      if (current?.id !== target.id) return;
      await enqueue("garage/" + target.id, fields);
      $("photoEditor").close();
    } catch (error) {
      text("photoIssue", error.message);
    } finally {
      saving = false;
      marker?.dragging.enable();
      disablePhotoControls();
    }
  };
  return {
    open,
    close,
    notice,
    refresh: refreshPage,
    cover,
    addMapPhotos,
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
