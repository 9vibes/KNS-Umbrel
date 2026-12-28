// Shared by the Map, Plan and live recording canvases.
function setupMapTools(actions) {
  const el = (id) => document.getElementById(id);
  const field = el("coords"),
    box = el("mapSearch"),
    results = el("mapMatches");
  const layers = el("layersPanel"),
    suggestions = el("mapSuggestions");
  const sheet = el("sheet");
  let map,
    marker,
    point,
    queryController,
    options = [],
    active = -1,
    dismissTap = false;
  const onlineCache = new Map();
  const narrow = matchMedia("(max-width: 370px)");
  const placeholder = () => {
    field.placeholder = narrow.matches
      ? "Search trails or coordinates"
      : "Search trails, places or coordinates";
  };
  placeholder();
  narrow.addEventListener("change", placeholder);

  // Mobile keyboards resize the visual viewport without always resizing the page.
  function fitResults() {
    if (suggestions.hidden) return;
    const area = window.visualViewport;
    const end = area ? area.offsetTop + area.height : innerHeight;
    suggestions.style.setProperty(
      "--room",
      Math.max(68, end - suggestions.getBoundingClientRect().top - 14) + "px",
    );
  }
  window.visualViewport?.addEventListener("resize", fitResults);
  window.visualViewport?.addEventListener("scroll", fitResults);
  function fold(collapsed) {
    sheet.classList.toggle("folded", collapsed);
    const button = el("foldSheet");
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute(
      "aria-label",
      (button.title = collapsed ? "Expand panel" : "Collapse panel"),
    );
    sheet.scrollTop = 0;
    actions.onFold();
  }
  el("foldSheet").onclick = () => fold(!sheet.classList.contains("folded"));
  function showLayers(open) {
    layers.hidden = !open;
    el("layer").setAttribute("aria-expanded", String(open));
    if (open) hideResults();
    refreshPin();
  }
  el("layer").onclick = () => showLayers(layers.hidden);
  el("layerClose").onclick = () => {
    showLayers(false);
    el("layer").focus();
  };
  const choices = [...layers.querySelectorAll("[data-layer]")];
  for (const item of choices) {
    item.onclick = () => {
      showLayers(false);
      el("layer").focus();
      actions.layer(item.dataset.layer);
    };
  }
  function syncLayer(key) {
    el("geoMode").value = key;
    for (const button of choices) {
      const on = key === button.dataset.layer;
      button.setAttribute("aria-pressed", String(on));
      if (on)
        el("layer").title =
          "Map layers · " + button.querySelector("span").firstChild.textContent;
    }
  }
  function zoomStatus() {
    el("worldPlus").disabled = map.getZoom() >= map.getMaxZoom();
    el("worldMinus").disabled = map.getZoom() <= map.getMinZoom();
  }
  function bindMap(m) {
    map = m;
    zoomStatus();
    map.on("zoomend", zoomStatus);
    el("worldPlus").onclick = () => map.zoomIn();
    el("worldMinus").onclick = () => map.zoomOut();
    el("extent").onclick = () => {
      if (point) actions.focusPoint(point);
      else actions.fit();
    };
  }

  function refreshPin() {
    const label = actions.pointAction();
    el("usePin").textContent = label;
    el("pinTools").hidden =
      !point || !label || !suggestions.hidden || !layers.hidden;
    el("extent").title = point ? "Center on pin" : "Fit trails";
    el("extent").setAttribute("aria-label", el("extent").title);
  }
  function removePoint() {
    marker?.remove();
    marker = null;
    point = null;
    el("pinCoords").textContent = "";
    refreshPin();
  }
  function controls() {
    el("shortcut").hidden = field.value.length > 0;
    el("clearMap").hidden = !field.value;
    el("showPoint").hidden = active < 0 || suggestions.hidden;
  }
  function abortLookup() {
    queryController?.abort();
    queryController = null;
    el("lookupPlace").disabled = false;
  }
  function hideResults() {
    abortLookup();
    suggestions.hidden = true;
    el("searchCredit").hidden = el("lookupPlace").hidden = true;
    results.replaceChildren();
    options = [];
    active = -1;
    field.setAttribute("aria-expanded", "false");
    field.removeAttribute("aria-activedescendant");
    el("searchHelp").textContent = "";
    controls();
    refreshPin();
  }
  function clear() {
    field.value = "";
    hideResults();
    removePoint();
    el("mapAnnouncement").textContent = "";
  }
  function reset() {
    clear();
    showLayers(false);
    fold(false);
    onlineCache.clear();
    if (box.contains(document.activeElement)) document.activeElement.blur();
  }
  function pointLabel(coords) {
    return coords.map((x) => Number(x.toFixed(6)).toString()).join(", ");
  }
  function pin(coords, name) {
    removePoint();
    point = coords;
    field.value = name || field.value.trim() || pointLabel(point);
    field.scrollLeft = 0;
    const icon = el("pinTools").querySelector("svg").cloneNode(true);
    marker = L.marker(point, {
      icon: L.divIcon({
        className: "searchMarker",
        iconSize: [32, 38],
        iconAnchor: [16, 36],
        html: icon,
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 400,
    }).addTo(map);
    el("pinCoords").textContent = pointLabel(point);
    el("mapAnnouncement").textContent = "Pin at " + pointLabel(point);
    refreshPin();
    controls();
    if (innerHeight < 620) fold(true);
    actions.focusPoint(point);
  }
  el("usePin").onclick = () => {
    if (!point || !actions.pointAction()) return;
    const target = point;
    clear();
    actions.addPoint(target);
    el("mapAnnouncement").textContent = "Point added to plan";
  };
  el("clearMap").onclick = () => {
    const editing = !suggestions.hidden;
    clear();
    if (editing) {
      field.focus();
      render();
    } else field.blur();
  };
  function activate(index, scroll = false) {
    if (active >= 0)
      results.children[active]?.setAttribute("aria-selected", "false");
    active = index;
    const row = results.children[index];
    if (!row) return;
    row.setAttribute("aria-selected", "true");
    field.setAttribute("aria-activedescendant", row.id);
    controls();
    if (scroll) row.scrollIntoView({ block: "nearest" });
  }
  function choose(index) {
    const result = options[index];
    if (!result) return;
    hideResults();
    field.blur();
    if (result.trail) actions.openTrail(result.trail);
    else pin(result.coords, result.name);
  }
  function option(data, title, subtitle) {
    const i = options.push(data) - 1;
    const row = document.createElement("button");
    row.id = "mapResult" + i;
    row.type = "button";
    row.setAttribute("role", "option");
    row.tabIndex = -1;
    row.setAttribute("aria-selected", "false");
    const icon = (data.trail ? el("planner") : el("pinTools"))
      .querySelector("svg")
      .cloneNode(true);
    const titleEl = document.createElement("span");
    titleEl.textContent = title;
    const hint = document.createElement("small");
    hint.textContent = subtitle;
    titleEl.append(hint);
    row.append(icon, titleEl);
    row.onpointermove = (e) => {
      if (e.pointerType === "mouse" && active !== i) activate(i);
    };
    row.onmousedown = (e) => e.preventDefault();
    row.onclick = () => choose(i);
    results.append(row);
  }
  function render() {
    showLayers(false);
    hideResults();
    suggestions.hidden = false;
    fitResults();
    field.setAttribute("aria-expanded", "true");
    const value = field.value.trim();
    const coords = parseCoordinates(value);
    const help = el("searchHelp");
    if (coords) {
      if (Math.abs(coords[0]) > 85.05112878)
        help.textContent =
          "This map covers latitudes up to 85.051129° north or south.";
      else option({ coords }, pointLabel(coords), "Show this point on the map");
    } else {
      const needle = value.toLocaleLowerCase();
      const trails = actions
        .routes()
        .filter((r) => r.name.toLocaleLowerCase().includes(needle));
      for (const trail of trails.slice(0, value ? 6 : 3))
        option({ trail }, trail.name, "Saved trail · Open in Map");
      const coordinateLike =
        (/\d/.test(value) && /^[+\-−–.\d\s°º˚′'’″"”NSEW,:;/]+$/i.test(value)) ||
        /[°º˚′″]|^\s*(?:lat|lon|lng)\b/i.test(value);
      if (!value) {
        help.textContent = "Enter latitude, longitude or a place name.";
        option(
          { coords: [38.573, -109.55] },
          "38.573, −109.55",
          "Decimal degrees · Example",
        );
        option(
          { coords: [38.573, -109.55] },
          "38°34′22.8″N 109°33′00″W",
          "Degrees, minutes, seconds · Example",
        );
      } else if (coordinateLike && !trails.length) {
        help.textContent =
          "Check latitude and longitude. Use 38.573, -109.55 or 38°34′22.8″N 109°33′00″W.";
      } else if (!coordinateLike) {
        if (!trails.length)
          help.textContent =
            value.length < 2
              ? "Keep typing to search."
              : "No matching saved trails.";
        if (value.length >= 2 && /\p{L}/u.test(value))
          el("lookupPlace").hidden = false;
      }
    }
    if (options.length && value) activate(0);
    controls();
    refreshPin();
  }
  // Search for a place only on explicit request. Never send typing or GPS pairs.
  el("lookupPlace").onclick = async () => {
    const q = field.value.trim();
    if (
      !q ||
      parseCoordinates(q) ||
      el("lookupPlace").hidden ||
      queryController
    )
      return;
    field.blur();
    const controller = (queryController = new AbortController());
    const help = el("searchHelp");
    el("lookupPlace").disabled = true;
    help.textContent = "Searching OpenStreetMap…";
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      let matches = onlineCache.get(q);
      if (!matches) {
        const params = new URLSearchParams({ q, limit: "5" });
        const res = await fetch("/api/v1/geocoding/search?" + params, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) throw Error();
        const { features } = await res.json();
        matches = features.filter(
          (f) =>
            f.geometry?.type === "Point" &&
            f.properties?.display_name &&
            Number.isFinite(f.geometry.coordinates[0]) &&
            Number.isFinite(f.geometry.coordinates[1]) &&
            Math.abs(f.geometry.coordinates[0]) <= 180 &&
            Math.abs(f.geometry.coordinates[1]) <= 85.05112878,
        );
        if (queryController !== controller) return;
        if (onlineCache.size >= 12)
          onlineCache.delete(onlineCache.keys().next().value);
        onlineCache.set(q, matches);
      }
      if (queryController !== controller) return;
      el("lookupPlace").hidden = true;
      el("searchCredit").hidden = false;
      help.textContent = matches.length
        ? "Places"
        : "No places found. Try a city and region.";
      for (const { geometry, properties } of matches) {
        const [lon, lat] = geometry.coordinates;
        const name = properties.name || properties.display_name;
        option({ coords: [lat, lon], name }, name, properties.display_name);
      }
      if (matches.length) activate(options.length - matches.length);
      controls();
    } catch {
      if (queryController === controller)
        help.textContent =
          "Place search unavailable. Try coordinates or a saved trail.";
    } finally {
      clearTimeout(timeout);
      if (queryController === controller) {
        queryController = null;
        el("lookupPlace").disabled = false;
      }
    }
  };
  field.onfocus = () => {
    if (suggestions.hidden) render();
  };
  field.onclick = () => {
    if (suggestions.hidden) render();
  };
  field.oninput = () => {
    removePoint();
    render();
  };
  field.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (suggestions.hidden) render();
      if (options.length)
        activate(
          active < 0
            ? e.key === "ArrowDown"
              ? 0
              : options.length - 1
            : (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
                options.length,
          true,
        );
    }
  };
  el("findMap").onsubmit = (e) => {
    e.preventDefault();
    if (suggestions.hidden) render();
    if (active >= 0) choose(active);
    else if (el("lookupPlace").hidden === false) el("lookupPlace").focus();
    else field.focus();
  };
  document.addEventListener("keydown", (e) => {
    if (
      el("atlas").hidden ||
      document.querySelector("dialog[open]") ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.isComposing
    )
      return;
    if (
      !suggestions.hidden &&
      options.length > 0 &&
      document.activeElement === document.body
    ) {
      if (e.key === "Enter" && active >= 0) {
        e.preventDefault();
        choose(active);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        field.focus();
        field.onkeydown(e);
        return;
      }
    }
    if (
      e.key === "/" &&
      !box.hidden &&
      !e.target.closest("input,select,textarea,[contenteditable]")
    ) {
      e.preventDefault();
      field.focus();
      field.select();
    } else if (e.key === "Escape") {
      if (!layers.hidden) {
        showLayers(false);
        el("layer").focus();
      } else if (!suggestions.hidden || field.value) {
        clear();
        field.blur();
      }
    }
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (el("atlas").hidden) return;
      const onMap = el("world").contains(e.target);
      dismissTap = onMap && (!layers.hidden || !suggestions.hidden);
      if (!suggestions.hidden && !box.contains(e.target)) hideResults();
      if (
        !layers.hidden &&
        !layers.contains(e.target) &&
        !el("layer").contains(e.target)
      )
        showLayers(false);
    },
    true,
  );
  document.addEventListener("focusin", (e) => {
    if (!suggestions.hidden && !box.contains(e.target)) hideResults();
    if (
      !layers.hidden &&
      !layers.contains(e.target) &&
      e.target !== el("layer")
    )
      showLayers(false);
  });
  return {
    bindMap,
    syncLayer,
    refreshPin,
    reset,
    clear,
    fold,
    dismissedTap: () => dismissTap,
  };
}
