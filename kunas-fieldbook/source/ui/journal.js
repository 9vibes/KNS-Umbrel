"use strict";

// One independent set of controls per collection. The same form moves
// into a dialog on small screens, so a resize never discards a selection.
function journalFilters(id, render) {
  const drives = id === "drive";
  const input = $(drives ? "driveSearch" : "search");
  const side = $(id + "Side"),
    open = $(id + "Filters"),
    sheet = $(id + "Sheet");
  const form = document.createElement("form");
  form.className = "filterBody";
  const reset = () => {
    input.value = "";
    form.reset();
  };
  const terrain = ["Sand", "Rock", "Mud", "Gravel", "Mixed", "Unknown"];
  form.innerHTML = `
    <div class="filterTitle"><h3>Filters</h3><button type="button" class="link resetFilters">Reset</button></div>
    <label>Sort by<select name="sort">
      <option value="">Newest first</option><option value="old">Oldest first</option><option value="name">Name A–Z</option><option value="distance">Longest first</option><option value="climb">Most ascent</option>
    </select></label>
    <label>Source<select name="source">
      <option value="">All sources</option><option value="import">Imported GPX</option><option value="drawn">Drawn route</option><option value="recorded">From drive</option>
    </select></label>
    <label>Difficulty<select name="level">
      <option value="">All levels</option><option value="easy">Easy · 1–3</option><option value="middle">Intermediate · 4–6</option><option value="hard">Hard · 7–10</option><option value="unknown">Unrated</option>
    </select></label>
    <label>Drivetrain<select name="drivetrain">
      <option value="">All drivetrains</option><option value="4WD">4x4</option><option>4x4 Lockers</option><option>AWD</option><option>2WD</option><option>Unknown</option>
    </select></label>
    <label>Max clearance required (in)<input name="clearance" type="number" min="0" step="any" placeholder="Any"></label>
    <fieldset><legend>Surface</legend><div class="terrainChoices">${terrain.map((v) => '<label><input type="checkbox" name="terrain" value="' + v + '"><span>' + v + "</span></label>").join("")}</div></fieldset>
    <fieldset><legend>Distance (<span class="distanceUnit"></span>)</legend>
      <div class="rangePair"><input type="number" name="min" inputmode="decimal" min="0" step="any" aria-label="Minimum distance" placeholder="Min"><span>–</span><input type="number" name="max" inputmode="decimal" min="0" step="any" aria-label="Maximum distance" placeholder="Max"></div></fieldset>
    <fieldset><legend>Ascent (<span class="gainUnit"></span>)</legend>
      <div class="rangePair"><input type="number" name="gainMin" inputmode="decimal" min="0" step="any" aria-label="Minimum ascent" placeholder="Min"><span>–</span><input type="number" name="gainMax" inputmode="decimal" min="0" step="any" aria-label="Maximum ascent" placeholder="Max"></div></fieldset>
    <label>Activity<select name="status"><option value="">Any activity</option><option value="driven">Driven</option><option value="unvisited">Not driven</option><option value="logged">Has log entries</option></select></label>
    <label class="onlyPhotos"><input type="checkbox" name="photos">With photos</label>
    <button class="primary seeFiltered" type="submit">Show results</button>`;
  const field = (name) => form.elements.namedItem(name);
  if (drives) {
    field("source").closest("label").remove();
    field("status").closest("label").remove();
  }
  const show = form.querySelector(".seeFiltered");
  let miles = $("units").value === "mi";
  function units() {
    const now = $("units").value === "mi";
    if (miles !== now) {
      for (const name of ["min", "max", "gainMin", "gainMax"]) {
        const ratio = name.startsWith("gain") ? 3.28084 : 0.621371;
        const control = field(name);
        if (control.value !== "")
          control.value = +(control.value * (now ? ratio : 1 / ratio)).toFixed(
            3,
          );
      }
    }
    miles = now;
    form.querySelector(".distanceUnit").textContent = miles ? "mi" : "km";
    form.querySelector(".gainUnit").textContent = miles ? "ft" : "m";
  }
  function apply(rows) {
    units();
    rows = rows.map((r) =>
      summaries.has(r.id) ? { ...r, ...summaries.get(r.id) } : r,
    );
    const values = new FormData(form);
    const q = input.value.trim().toLowerCase(),
      source = values.get("source"),
      level = values.get("level"),
      drivetrain = values.get("drivetrain"),
      clearance = values.get("clearance"),
      status = values.get("status"),
      surfaces = values.getAll("terrain");
    const count = [...values.entries()].filter(([, v]) => v).length;
    open.textContent = count ? "Filters · " + count : "Filters";
    open.classList.toggle("applied", !!count);
    const between = (v, min, max) =>
      (!values.get(min) || v >= Number(values.get(min))) &&
      (!values.get(max) || v <= Number(values.get(max)));
    const pictured = new Set(
      (state.waypoints || [])
        .filter((w) => w.photos?.length)
        .map((w) => w.trail),
    );
    const result = rows.filter((r) => {
      const a = activity(r),
        { source: origin, notes, offroad } = trailDetails(r);
      if (
        q &&
        ![r.name, origin, notes, ...Object.values(offroad), ...(drives ? a.logs.map((l) => l.text) : [])]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
        return false;
      if (
        source &&
        source !== (a.drawn ? "drawn" : a.promoted ? "recorded" : "import")
      )
        return false;
      const { difficulty: grade, surface: road, clearanceIn } = offroad;
      const drive = (offroad.drivetrain || "").toUpperCase()
        .replace(/^4X4 LOCKERS$/, "4x4 Lockers").replace(/^4X4$/, "4WD").replace(/^4X2$/, "2WD") || "Unknown";
      if (drivetrain && drivetrain !== drive) return false;
      if (clearance && (clearanceIn == null || clearanceIn > Number(clearance))) return false;
      if (
        level &&
        level !==
          (!grade
            ? "unknown"
            : grade <= 3
              ? "easy"
              : grade <= 6
                ? "middle"
                : "hard")
      )
        return false;
      if (
        surfaces.length &&
        !surfaces.includes(terrain.includes(road) ? road : "Unknown")
      )
        return false;
      if (
        !between(r.distance * (miles ? 0.000621371 : 0.001), "min", "max") ||
        !between(r.elevation_gain * (miles ? 3.28084 : 1), "gainMin", "gainMax")
      )
        return false;
      if (
        (status === "driven" && !a.driven) ||
        (status === "unvisited" && a.driven) ||
        (status === "logged" && !a.logs.length)
      )
        return false;
      if (
        values.has("photos") &&
        !trailView.cover(r) &&
        !pictured.has(r.id) &&
        !a.logs.some((l) => l.photos?.length)
      )
        return false;
      return true;
    });
    const stamp = (r) => (drives ? r.date || r.created : r.created);
    const sort = values.get("sort");
    if (sort === "name") result.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "distance")
      result.sort((a, b) => b.distance - a.distance);
    else if (sort === "climb")
      result.sort((a, b) => b.elevation_gain - a.elevation_gain);
    else
      result.sort(
        (a, b) =>
          (stamp(a) || "").localeCompare(stamp(b) || "") *
          (sort === "old" ? 1 : -1),
      );
    show.textContent =
      "Show " +
      result.length +
      " " +
      (drives
        ? result.length === 1
          ? "drive"
          : "drives"
        : result.length === 1
          ? "trail"
          : "trails");
    return result;
  }
  function clear() {
    reset();
    render();
  }
  form.querySelector(".resetFilters").onclick = clear;
  form.oninput = input.oninput = () => render();
  form.onsubmit = (e) => {
    e.preventDefault();
    sheet.close();
  };
  side.append(form);
  open.onclick = () => {
    sheet.append(form);
    sheet.showModal();
    sheet.scrollTop = 0;
  };
  sheet.onclose = () => side.append(form);
  const media = matchMedia("(min-width: 901px)");
  media.addEventListener("change", () => {
    if (media.matches && sheet.open) sheet.close();
  });
  units();
  return { apply, reset, clear, units };
}
