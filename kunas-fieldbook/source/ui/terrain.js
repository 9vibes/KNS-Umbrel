"use strict";
// Public terrain only. The default grid ships in the Umbrel image. The
// finer tiles are requested only after an explicit tap and confirmation.
const terrain = (() => {
  const cache = new Map();
  async function load(key, fine) {
    if (cache.has(key)) return cache.get(key);
    const job = (async () => {
      const r = await fieldbookSession.fetch("/api/v1/terrain?" + key, {
        signal: AbortSignal.timeout(22000),
      });
      if (!r.ok) throw Error("Terrain unavailable");
      if (!fine) {
        const raw = await r.arrayBuffer();
        if (raw.byteLength !== 122 * 122 * 2)
          throw Error("Incomplete terrain grid");
        const data = new DataView(raw);
        return (i) => data.getInt16(i * 2, true);
      }
      const img = new Image(),
        url = URL.createObjectURL(await r.blob());
      try {
        img.src = url;
        await img.decode();
        if (img.width !== 256 || img.height !== 256)
          throw Error("Invalid terrain tile");
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 256;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, 256, 256).data;
        return (i) =>
          data[4 * i] * 256 + data[4 * i + 1] + data[4 * i + 2] / 256 - 32768;
      } finally {
        URL.revokeObjectURL(url);
      }
    })();
    cache.set(key, job);
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    try {
      return await job;
    } catch (e) {
      cache.delete(key);
      throw e;
    }
  }
  function cell(lat, lon, fine) {
    if (fine && Math.abs(lat) > 85.0511)
      throw Error("Outside detailed coverage");
    const size = fine ? 4096 : 180;
    const u = ((lon + 180) / 360) * size;
    const v = fine
      ? ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size
      : (90 - lat) / 2;
    const x = Math.max(0, Math.min(size - 1, Math.floor(u))),
      y = Math.max(0, Math.min((fine ? size : 90) - 1, Math.floor(v)));
    const coord = (t) =>
      fine ? Math.max(0, Math.min(254.99999, t * 256 - 0.5)) : t * 120 + 0.5;
    return {
      key: "x=" + x + "&y=" + y + (fine ? "&detail=1" : ""),
      x: coord(u - x),
      y: coord(v - y),
    };
  }
  function sample(read, { x, y }, stride) {
    const a = Math.floor(x),
      b = Math.floor(y),
      i = b * stride + a,
      dx = x - a,
      dy = y - b;
    const values = [
      read(i),
      read(i + 1),
      read(i + stride),
      read(i + stride + 1),
    ];
    if (values.some((h) => h < -500 || h > 9000)) return null;
    const [p, q, r, s] = values;
    return (
      Math.round(
        10 *
          ((p * (1 - dx) + q * dx) * (1 - dy) + (r * (1 - dx) + s * dx) * dy),
      ) / 10
    );
  }
  // A two-point drawing still needs samples between its endpoints. Keep
  // samples out of the editable GPX, and never draw across segment gaps.
  async function calculate(data, fine = false) {
    if (!data.length) return;
    const empty = data.every((s) =>
      s.every((p) => !Number.isFinite(p[2]) || p[2] === 0),
    );
    const source = data.rawTrack || data;
    if (
      !empty &&
      !data.rawTrack &&
      source.every((s) => s.every((p) => Number.isFinite(p[2])))
    )
      return;
    const noRecording = source.every((s) =>
      s.every((p) => !Number.isFinite(p[2]) || p[2] === 0),
    );
    const distance = source.reduce(
      (sum, s) =>
        sum +
        s.reduce(
          (sum, p, i) => sum + (i ? L.latLng(s[i - 1]).distanceTo(p) : 0),
          0,
        ),
      0,
    );
    const step = Math.max(fine ? 35 : 240, distance / 12000);
    const pending = new Map();
    function point(p) {
      if (!noRecording && Number.isFinite(p[2])) return p;
      const c = cell(p[0], p[1], fine);
      if (!pending.has(c.key)) pending.set(c.key, []);
      const copy = p.slice(0, 2);
      pending.get(c.key).push([copy, c]);
      return copy;
    }
    const segments = source.map((s) => {
      const pts = [];
      s.forEach((p, i) => {
        if (i && noRecording) {
          const a = s[i - 1],
            count = Math.ceil(L.latLng(a).distanceTo(p) / step);
          for (let j = 1; j < count; j++)
            pts.push(
              point([
                a[0] + ((p[0] - a[0]) * j) / count,
                ((a[1] + (deltaLon(p[1] - a[1]) * j) / count + 540) % 360) -
                  180,
              ]),
            );
        }
        pts.push(point(p));
      });
      return pts;
    });
    if (pending.size > 120) throw Error("Route too long for this resolution");
    const keys = [...pending.keys()];
    let added = 0,
      failed = false;
    async function worker() {
      while (keys.length && !failed) {
        const key = keys.pop();
        try {
          const read = await load(key, fine);
          for (const [p, c] of pending.get(key)) {
            const h = sample(read, c, fine ? 256 : 122);
            if (h !== null) {
              p[2] = h;
              added++;
            }
          }
        } catch (e) {
          failed = true;
          throw e;
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
    if (!added) throw Error("No matching terrain");
    data.rawTrack = source === data ? data.slice() : source;
    for (let i = 0; i < segments.length; i++) data[i] = segments[i];
    data.estimated = fine ? "detail" : "local";
    data.terrainFailed = false;
  }
  return { calculate };
})();
