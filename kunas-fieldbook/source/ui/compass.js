"use strict";
// Use our own controls and GPS course. No device-orientation sensor, implicit
// gestures or extra controls on the trail, photo or shared preview maps.
L.Map.mergeOptions({
  rotateControl: false,
  shiftKeyRotate: false,
  pitchDrag: false,
  touchRotate: false,
  touchPitch: false,
  compassBearing: false,
});

function setupCompass() {
  let map = null,
    courseUp = false,
    solo = null,
    generation = 0,
    requesting = false,
    anchor = null,
    course = null,
    fixedAt = 0;
  const button = $("locate"),
    north = $("northUp"),
    sheet = $("sheet");
  const wrap = (degrees) => ((degrees % 360) + 360) % 360;
  const angle = () => (map ? wrap(map.getBearing()) : 0);
  const following = () => !!positionLayer && follow;
  const driving = () => navWatch !== null || watch !== null;
  function label() {
    if (courseUp)
      return course === null ? "Waiting for movement" : "Heading up";
    return Math.round(angle()) % 360 === 0 ? "North up" : "Map rotated";
  }
  function sync() {
    const bearing = angle(),
      degrees = Math.round(wrap(-bearing)) % 360;
    $("northNeedle").style.transform = "rotate(" + bearing + "deg)";
    north.title = (degrees ? degrees + "° up" : "North up") + " · Reset north";
    north.setAttribute(
      "aria-label",
      "Reset map to north up, " + degrees + " degrees up",
    );
    const ready = !!fixedAt;
    const title = requesting
      ? "Locating…"
      : courseUp
        ? "Return to north up"
        : ready
          ? "Follow direction of travel"
          : "My location";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.setAttribute("aria-pressed", String(courseUp));
    button.setAttribute("aria-busy", String(requesting));
    button.classList.toggle("hasFix", ready);
    button.classList.toggle("waiting", courseUp && course === null);
    const icon = positionLayer?.getElement();
    if (icon) {
      icon.classList.toggle("directed", course !== null);
      icon.style.setProperty(
        "--direction",
        wrap((course || 0) + bearing) + "deg",
      );
    }
    const status = label();
    for (const id of ["readout", "notice"]) {
      const node = $(id);
      if (
        /^(GPS ±|Following segment )/.test(node.textContent) &&
        / · (North up|Heading up|Waiting for movement|Map rotated)$/.test(
          node.textContent,
        )
      ) {
        const next = node.textContent.replace(/ · [^·]+$/, " · " + status);
        if (next !== node.textContent) node.textContent = next;
      }
    }
  }
  function bind(m) {
    map = m;
    map.on("rotate", sync);
    map.on("resize", () => {
      if (following())
        requestAnimationFrame(() => {
          if (following()) recenter();
        });
    });
    sync();
  }
  // An offset in screen pixels must be transformed back to map coordinates
  // before converting it to a geographic center. Keep the driver clear of
  // the panel and show more of the road ahead in heading-up mode.
  function centerAt(point, zoom, offset) {
    const rad = (-angle() * Math.PI) / 180,
      cos = Math.cos(rad),
      sin = Math.sin(rad);
    const delta = L.point(
      offset.x * cos - offset.y * sin,
      offset.x * sin + offset.y * cos,
    );
    const center = map.unproject(
      map.project(point, zoom).subtract(delta),
      zoom,
    );
    map.setView(center, zoom, { animate: false });
  }
  function fit(bounds, options) {
    if (!angle()) return map.fitBounds(bounds, options);
    const a = L.point(options.paddingTopLeft || options.padding),
      b = L.point(options.paddingBottomRight || options.padding);
    const zoom = Math.min(
      options.maxZoom ?? map.getMaxZoom(),
      map.getBoundsZoom(bounds, false, a.add(b)),
    );
    const midpoint = map.unproject(
      map
        .project(bounds.getNorthEast(), zoom)
        .add(map.project(bounds.getSouthWest(), zoom))
        .divideBy(2),
      zoom,
    );
    centerAt(midpoint, zoom, a.subtract(b).divideBy(2));
  }
  // Screen coordinates shared by route fitting, the elevation cursor and GPS.
  // The desktop toolbar takes space below the trail instead of to its right.
  function controlEdges(box) {
    const dock = $("mapDock");
    const bounds = dock.getBoundingClientRect();
    if (!dock.classList.contains("horizontal"))
      return { right: bounds.left, bottom: box.bottom };
    const panel = $("mapRoutePanel");
    return {
      right: panel.hidden ? box.right : panel.getBoundingClientRect().left,
      bottom: bounds.top,
    };
  }
  function place(point, zoom, drivingView = false) {
    const size = map.getSize(),
      box = map.getContainer().getBoundingClientRect(),
      rect = sheet.getBoundingClientRect();
    const side =
      sheet.hidden ||
      getComputedStyle(sheet).getPropertyValue("--side-panel").trim() === "1" ||
      (rect.width <= size.x * 0.55 && rect.left <= box.left + 35);
    const left = side && !sheet.hidden ? rect.right - box.left + 8 : 8;
    const edges = controlEdges(box);
    const right =
      side && edges.right > box.left
        ? edges.right - box.left - 10
        : size.x - Math.min(84, size.x * 0.19);
    const top = Math.min(83, size.y * 0.27);
    const bottom = side
      ? edges.bottom - box.top - 24
      : Math.max(top + 40, rect.top - box.top - 8);
    const dx = (left + right - size.x) / 2;
    const dy = top + (bottom - top) * (drivingView ? 0.63 : 0.5) - size.y / 2;
    centerAt(point, zoom, L.point(dx, dy));
  }
  function recenter(ensureZoom = false) {
    if (!positionLayer || !map) return;
    const z = map.getZoom();
    place(
      positionLayer.getLatLng(),
      ensureZoom ? Math.max(z, 16) : z,
      courseUp,
    );
  }
  function takeOver() {
    generation++;
    requesting = false;
    if (solo !== null) navigator.geolocation.clearWatch(solo);
    solo = null;
    sync();
  }
  function detach() {
    follow = false;
    courseUp = false;
    takeOver();
  }
  function reset() {
    if (!map) return;
    detach();
    course = anchor = null;
    fixedAt = 0;
    positionLayer?.remove();
    positionLayer = null;
    if (angle()) map.setBearing(0);
    sync();
  }
  function northUp() {
    courseUp = false;
    takeOver();
    map.setBearing(0);
    if (following()) recenter();
    sync();
    $("mapAnnouncement").textContent = "North up";
  }
  function turn(delta) {
    courseUp = false;
    takeOver();
    map.setBearing(Math.round(angle()) + delta);
    if (following()) recenter();
    $("mapAnnouncement").textContent = north.title;
  }
  $("turnLeft").onclick = () => turn(-15);
  $("turnRight").onclick = () => turn(15);
  north.onclick = northUp;
  $("foldSheet").addEventListener("click", () =>
    requestAnimationFrame(() => {
      if (following()) recenter();
    }),
  );

  // Heading is a clockwise GPS course from true north. Derive a bearing
  // from successive reliable positions if a browser omits it. Retain the
  // previous heading when stopped rather than following GPS scatter.
  function direction(c, point) {
    const { speed, heading, accuracy } = c;
    const moved = anchor ? anchor.point.distanceTo(point) : 0;
    const meaningful =
      anchor && moved >= Math.max(5, (accuracy + anchor.accuracy) * 0.45);
    const slow = Number.isFinite(speed) && speed >= 0 && speed < 0.6;
    const native = Number.isFinite(heading) && heading >= 0 && heading <= 360;
    if (!slow && native) {
      course = wrap(heading);
      anchor = { point, accuracy };
    } else if (!slow && meaningful) {
      const rad = Math.PI / 180,
        a = anchor.point.lat * rad,
        b = point.lat * rad;
      const dl = (point.lng - anchor.point.lng) * rad;
      course = wrap(
        Math.atan2(
          Math.sin(dl) * Math.cos(b),
          Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl),
        ) / rad,
      );
      anchor = { point, accuracy };
    } else if (!anchor || slow) anchor = { point, accuracy };
  }
  function align() {
    if (courseUp && course !== null) {
      const next = wrap(-course);
      if (Math.abs(wrap(next - angle() + 180) - 180) > 0.8)
        map.setBearing(next);
    }
  }
  function fix(p) {
    const c = p.coords,
      point = L.latLng(c.latitude, c.longitude);
    if (c.accuracy > 50 && fixedAt) return;
    const first = !positionLayer;
    if (first) {
      positionLayer = L.marker(point, {
        interactive: false,
        keyboard: false,
        zIndexOffset: 1600,
        icon: L.divIcon({
          className: "driverFix",
          iconSize: [22, 22],
          html: '<span class="travelVector"></span><span class="driverDot"></span>',
        }),
      }).addTo(map);
    } else positionLayer.setLatLng(point);
    if (c.accuracy <= 50) {
      if (Date.now() - fixedAt > 30000) {
        course = null;
        anchor = null;
      }
      fixedAt = Date.now();
      direction(c, point);
      align();
    }
    sync();
    if (follow) recenter(first);
  }
  function live() {
    const token = ++generation;
    solo = navigator.geolocation.watchPosition(
      (p) => {
        if (generation === token && courseUp && !document.hidden) position(p);
      },
      (e) => {
        if (generation !== token) return;
        if (e.code === 1) reset();
        gpsError(e);
      },
      options,
    );
  }
  function locate() {
    if (requesting || !canLocate()) return;
    mapTools.clear();
    moved = true;
    follow = true;
    if (courseUp) {
      northUp();
      return;
    }
    if (!fixedAt) {
      if (driving()) {
        $("notice").textContent = "Waiting for GPS…";
        return;
      }
      requesting = true;
      sync();
      $("notice").textContent = "Locating…";
      const token = ++generation;
      navigator.geolocation.getCurrentPosition(
        (p) => {
          if (token !== generation || document.hidden) return;
          requesting = false;
          position(p);
        },
        (e) => {
          if (token !== generation) return;
          requesting = false;
          sync();
          gpsError(e);
        },
        options,
      );
      return;
    }
    if (Date.now() - fixedAt > 30000) {
      anchor = course = null;
    }
    courseUp = true;
    if (
      sheet.classList.contains("peek") &&
      sheet.offsetWidth > map.getSize().x * 0.55
    )
      mapTools.fold(true);
    align();
    recenter(true);
    sync();
    $("mapAnnouncement").textContent =
      course === null ? "Heading up. Waiting for movement." : "Heading up";
    if (!driving()) live();
  }
  return {
    bind,
    fix,
    reset,
    detach,
    recenter,
    following,
    controlEdges,
    place,
    fit,
    locate,
    takeOver,
    label,
  };
}
