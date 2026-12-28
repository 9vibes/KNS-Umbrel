"use strict";
// Shared by the settings form and its dedicated, single-request worker.
// Never call the app's authenticated API helper with a provider URL.
const publicValhalla = (() => {
  function base(input) {
    const value = typeof input === "string" ? input.trim() : "";
    if (
      !/^https:\/\/[a-z0-9]/i.test(value) ||
      value.length > 512 ||
      /[\s\\?#@]/.test(value)
    )
      return "";
    try {
      const url = new URL(value);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.origin === self.location.origin ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(
          url.hostname,
        ) ||
        /\.(localhost|local|internal|lan|home\.arpa)$/i.test(url.hostname) ||
        !/^\/[a-z0-9._~/-]*$/i.test(url.pathname)
      )
        return "";
      const path = url.pathname
        .replace(/\/+$/, "")
        .replace(/\/(route|trace_route|status)$/i, "");
      return url.origin + path.replace(/\/+$/, "");
    } catch {
      return "";
    }
  }
  const point = (p) =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180;
  function payload({ action, mode, points }) {
    const match = action === "match";
    if (
      (!match && action !== "route") ||
      !["track", "road"].includes(mode) ||
      !Array.isArray(points) ||
      points.length < 2 ||
      points.length > (match ? 1000 : 2) ||
      !points.every(point)
    )
      throw Error("Check route points.");
    const positions = points.map(([lat, lon]) => ({
      lat,
      lon,
      search_cutoff: 90,
    }));
    return {
      costing: "auto",
      units: "kilometers",
      shape_format: "polyline6",
      costing_options: {
        auto:
          mode === "track"
            ? {
                use_tracks: 1,
                use_highways: 0,
                use_tolls: 0,
                exclude_unpaved: false,
              }
            : { use_tracks: 0, use_highways: 0.7 },
      },
      ...(match
        ? {
            shape: positions,
            shape_match: "map_snap",
            trace_options: { search_radius: 40, gps_accuracy: 8 },
          }
        : { locations: positions }),
    };
  }
  const invalid = "Unexpected Valhalla response. Check the server URL.";
  function decode(shape) {
    if (typeof shape !== "string" || shape.length > 336000)
      throw Error(invalid);
    let pos = 0,
      lat = 0,
      lon = 0;
    const line = [];
    function next() {
      let n = 0,
        shift = 0,
        b;
      do {
        b = shape.charCodeAt(pos++) - 63;
        if (!(b >= 0 && b <= 63) || shift > 25) throw Error(invalid);
        n += (b & 31) * 2 ** shift;
        shift += 5;
      } while (b >= 32);
      return n & 1 ? ~(n >>> 1) : n >>> 1;
    }
    while (pos < shape.length) {
      lat += next();
      lon += next();
      const p = [lat / 1e6, lon / 1e6];
      if (!point(p) || line.length >= 24000) throw Error(invalid);
      line.push(p);
    }
    if (line.length < 2) throw Error(invalid);
    return line;
  }
  function result({ trip }) {
    const time = trip?.summary?.time;
    if (
      trip?.legs?.length !== 1 ||
      !Number.isFinite(time) ||
      time <= 0 ||
      time > 31536000
    )
      throw Error(invalid);
    const leg = trip.legs[0],
      line = decode(leg?.shape);
    if (
      !Array.isArray(leg.maneuvers) ||
      !leg.maneuvers.length ||
      leg.maneuvers.length > 5000
    )
      throw Error(invalid);
    let last = 0;
    const steps = leg.maneuvers.map((m) => {
      const i = m?.begin_shape_index;
      if (
        !Number.isInteger(i) ||
        i < last ||
        i >= line.length ||
        typeof m.instruction !== "string" ||
        !m.instruction.trim() ||
        m.instruction.length > 1024 ||
        !Number.isFinite(m.time) ||
        m.time < 0 ||
        m.time > 31536000
      )
        throw Error(invalid);
      last = i;
      return { i, text: m.instruction, seconds: Math.round(m.time) };
    });
    return { line, steps, seconds: Math.max(1, Math.round(time)) };
  }
  async function read(response, limit) {
    if (!response.ok) {
      if (response.status === 429)
        throw Error("Valhalla rate limit reached. Try again later.");
      if ([400, 422].includes(response.status))
        throw Error("No matching route. Check coverage or use Freehand.");
      throw Error(
        "Valhalla returned HTTP " + response.status + ". Check the server URL.",
      );
    }
    if (
      Number(response.headers.get("content-length")) > limit ||
      !response.body
    )
      throw Error(invalid);
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let size = 0,
      text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel();
        throw Error(invalid);
      }
      text += decoder.decode(value, { stream: true });
    }
    try {
      const json = JSON.parse(text + decoder.decode());
      if (!json || typeof json !== "object") throw Error();
      return json;
    } catch {
      throw Error(invalid);
    }
  }
  async function run({ server, body }) {
    const url = base(server);
    if (!url)
      throw Error(
        "Use a public HTTPS base URL without credentials or query parameters.",
      );
    const status = body?.action === "status";
    const endpoint = status
      ? "/status"
      : body?.action === "match"
        ? "/trace_route"
        : "/route";
    const options = {
      mode: "cors",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      method: status ? "GET" : "POST",
    };
    if (!status) {
      options.headers = { "Content-Type": "application/json" };
      options.body = JSON.stringify(payload(body));
    }
    const data = await read(
      await fetch(url + endpoint, options),
      status ? 65536 : 6 * 1024 * 1024,
    );
    if (status) {
      if (
        typeof data.version !== "string" ||
        !/^\d+\.\d+(\.\d+)?[-+.\w]{0,32}$/.test(data.version)
      )
        throw Error("This URL did not return a Valhalla version.");
      return { version: data.version };
    }
    return result(data);
  }
  return { base, run };
})();
if (typeof window === "undefined" && typeof self !== "undefined") {
  self.onmessage = async ({ data }) => {
    try {
      self.postMessage({ value: await publicValhalla.run(data) });
    } catch (e) {
      self.postMessage({
        error:
          e instanceof TypeError
            ? "Can’t reach Valhalla. Check the URL, connection and browser access (CORS)."
            : e.message,
      });
    }
  };
}
