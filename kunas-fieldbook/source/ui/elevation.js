"use strict";
// Only neighboring points with heights in the same GPX segment contribute
// to ascent and descent. The distance axis is the navigation route's axis.
function elevationSections(course) {
  const sections = course.ordered.map((_, index) => ({
    index,
    legs: [],
    start: 0,
    end: 0,
    low: Infinity,
    high: -Infinity,
    up: 0,
    down: 0,
    pairs: 0,
  }));
  const all = {
    index: -1,
    start: 0,
    end: course.total,
    legs: course.legs,
    low: Infinity,
    high: -Infinity,
    up: 0,
    down: 0,
    pairs: 0,
  };
  for (const leg of course.legs) {
    const section = sections[leg.index];
    if (!section.legs.length) section.start = leg.start;
    section.legs.push(leg);
    section.end = leg.start + leg.length;
    const a = leg.a.alt,
      b = leg.b.alt;
    for (const summary of [all, section]) {
      for (const h of [a, b])
        if (Number.isFinite(h)) {
          summary.low = Math.min(summary.low, h);
          summary.high = Math.max(summary.high, h);
        }
      if (Number.isFinite(a) && Number.isFinite(b)) {
        summary.up += Math.max(0, b - a);
        summary.down += Math.max(0, a - b);
        summary.pairs++;
      }
    }
  }
  return [all, ...sections.filter((s) => s.legs.length)];
}

function pointAlong(section, ratio) {
  if (!section.legs.length) return null;
  const distance =
    section.start +
    Math.max(0, Math.min(1, ratio)) * (section.end - section.start);
  let first = 0,
    last = section.legs.length - 1;
  while (first < last) {
    const mid = (first + last) >> 1;
    if (section.legs[mid + 1].start <= distance) first = mid + 1;
    else last = mid;
  }
  const { a, b, start, length, index } = section.legs[first];
  const f = Math.max(0, Math.min(1, (distance - start) / length));
  const h =
    Number.isFinite(a.alt) && Number.isFinite(b.alt)
      ? a.alt + (b.alt - a.alt) * f
      : f === 0
        ? a.alt
        : f === 1
          ? b.alt
          : null;
  return {
    lat: a.lat + (b.lat - a.lat) * f,
    lng: a.lng + (((b.lng - a.lng + 540) % 360) - 180) * f,
    distance,
    h,
    index,
  };
}

function elevationY(section, alt) {
  const span = section.high - section.low;
  if (!Number.isFinite(alt) || !(span > 0)) return 80;
  return 148 - (136 * (alt - section.low)) / span;
}

function elevationPaths(section) {
  let line = "",
    area = "",
    breaks = "",
    run = [],
    prev = null;
  const scale = 1000 / (section.end - section.start || 1);
  function flush() {
    if (run.length > 1) {
      // Preserve the high and low of each screen column on long recordings.
      const points = [];
      for (let i = 0; i < run.length;) {
        let j = i,
          lo = i,
          hi = i;
        while (
          j < run.length &&
          Math.floor(run[j][0]) === Math.floor(run[i][0])
        ) {
          if (run[j][1] < run[lo][1]) lo = j;
          if (run[j][1] > run[hi][1]) hi = j;
          j++;
        }
        for (const k of new Set([i, Math.min(lo, hi), Math.max(lo, hi), j - 1]))
          points.push(run[k]);
        i = j;
      }
      const path =
        "M" +
        points.map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join("L");
      line += path;
      area += path + "L" + points.at(-1)[0] + ",160H" + points[0][0] + "Z";
    }
    run = [];
  }
  for (const { a, b, index, length, start } of section.legs) {
    const x = (start - section.start) * scale;
    if (prev !== index) {
      flush();
      if (prev !== null) breaks += "M" + x + ",0V160";
      prev = index;
    }
    if (!(Number.isFinite(a.alt) && Number.isFinite(b.alt))) {
      flush();
      continue;
    }
    if (!run.length) run.push([x, elevationY(section, a.alt)]);
    run.push([x + length * scale, elevationY(section, b.alt)]);
  }
  flush();
  return { line, area, breaks };
}
