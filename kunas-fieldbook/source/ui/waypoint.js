"use strict";

// Camera files stay in the picker. Only the final pin and the separately
// rendered JPEG go into the driver's upload queue.
function photoCoordinates(tags) {
  const { Latitude: lat, Longitude: lng } = tags.gps || {};
  const valid = (axis, refs) => {
    const ref = tags.exif?.[axis + "Ref"]?.value?.join("");
    const parts = tags.exif?.[axis]?.value;
    return (
      refs.includes(ref) &&
      parts?.length === 3 &&
      parts.every(([n, d], i) => d > 0 && n >= 0 && (i === 0 || n / d < 60))
    );
  };
  if (
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lng) ||
    Math.abs(lng) > 180 ||
    !valid("GPSLatitude", ["N", "S"]) ||
    !valid("GPSLongitude", ["W", "E"])
  )
    return null;
  return { lat, lng };
}

async function waypointLocation(file) {
  try {
    const tags = ExifReader.load(await file.arrayBuffer(), {
      expanded: true,
      includeTags: {
        gps: true,
        exif: [
          "GPSLatitude",
          "GPSLongitude",
          "GPSLatitudeRef",
          "GPSLongitudeRef",
        ],
      },
      excludeTags: { mpf: true },
    });
    return photoCoordinates(tags);
  } catch {
    return null;
  }
}

function pointSymbol(id) {
  const icons = window.waypointSymbols || {};
  const key = Object.hasOwn(icons, id) ? id : "camera";
  const glyph = document.createElement("span");
  glyph.className = "pointSymbol";
  glyph.dataset.icon = key;
  glyph.setAttribute("aria-hidden", "true");
  glyph.textContent = icons[key] || "●";
  return glyph;
}

function setupIconPicker(change) {
  const dialog = $("iconPicker"),
    query = $("findIcon"),
    grid = $("iconOptions");
  const names = {
    camera: "Camera",
    campground: "Camp",
    "mountain-sun": "Scenic view",
    water: "Water crossing",
    "triangle-exclamation": "Hazard",
    "truck-monster": "4×4",
    "road-barrier": "Barrier",
    "gas-pump": "Fuel",
    bridge: "Bridge",
    binoculars: "Lookout",
    tree: "Forest",
    flag: "Flag",
    "hill-rockslide": "Rockslide",
    "person-hiking": "Trailhead",
    "kit-medical": "First aid",
    "square-parking": "Parking",
    fire: "Campfire",
    restroom: "Restroom",
    utensils: "Food",
    compass: "Compass",
  };
  const keywords = {
    camera: "photo picture snapshot",
    campground: "camp campsite tent camping",
    "mountain-sun": "scenic view overlook vista summit",
    water: "crossing creek river ford",
    "triangle-exclamation": "warning hazard danger caution",
    "truck-monster": "4x4 off road mud jeep",
    "road-barrier": "obstacle closed gate",
    "gas-pump": "fuel gas station petrol",
    bridge: "crossing",
    binoculars: "lookout viewpoint",
    tree: "forest shade",
    flag: "finish stop start",
    "hill-rockslide": "rocks boulder trail",
    "person-hiking": "trailhead hike",
    "kit-medical": "first aid",
    "square-parking": "parking lot",
    fire: "campfire",
    restroom: "bathroom toilet",
    utensils: "food lunch picnic",
  };
  const icons = window.waypointSymbols || { camera: "●" };
  const catalog = [
    ...new Set([...Object.keys(names), ...Object.keys(icons).sort()]),
  ].filter((id) => Object.hasOwn(icons, id));
  const label = (id) =>
    names[id] || id[0].toUpperCase() + id.slice(1).replaceAll("-", " ");
  let selected = "camera";
  function select(id) {
    selected = id;
    const b = $("chooseIcon");
    b.replaceChildren(pointSymbol(id));
    b.title = label(id);
    b.setAttribute("aria-label", "Change waypoint icon, " + label(id));
    change(id);
  }
  function list() {
    const words = query.value
      .toLowerCase()
      .trim()
      .split(/[\s-]+/);
    const matches = catalog.filter((id) => {
      const description = [
        id.replaceAll("-", " "),
        (names[id] || "").toLowerCase(),
        keywords[id] || "",
      ].join(" ");
      return words.every((word) => description.includes(word));
    });
    grid.replaceChildren();
    grid.scrollTop = 0;
    $("iconEmpty").hidden = matches.length > 0;
    let rendered = 0;
    function more() {
      const batch = document.createDocumentFragment();
      for (const id of matches.slice(rendered, rendered + 60)) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.icon = id;
        b.setAttribute("aria-pressed", String(id === selected));
        b.append(pointSymbol(id), document.createTextNode(label(id)));
        b.onclick = () => {
          select(id);
          dialog.close();
        };
        batch.append(b);
        rendered++;
      }
      grid.append(batch);
    }
    more();
    grid.onscroll = () => {
      if (
        rendered < matches.length &&
        grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 180
      )
        more();
    };
  }
  $("chooseIcon").onclick = () => {
    query.value = "";
    dialog.showModal();
    list();
  };
  query.oninput = list;
  $("closeIcons").onclick = () => dialog.close();
  return { select, value: () => selected };
}
