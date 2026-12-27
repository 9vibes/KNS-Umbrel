// Parse pasted pairs locally. No inference from IP, browser location or map center.
function parseCoordinates(input) {
  if (typeof input !== "string" || input.length > 160) return null;
  const text = input
    .trim()
    .toUpperCase()
    .replace(/[−–—]/g, "-")
    .replace(/[º˚]/g, "°")
    .replace(/[′’‘`´]/g, "'")
    .replace(/[″”“]|''/g, '"')
    .replace(/\bLAT(?:ITUDE)?\b\s*[:=]?\s*/g, "")
    .replace(/\b(?:LON(?:G(?:ITUDE)?)?|LNG)\b\s*[:=]?\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /[^\d.+°'" NSEW,;:/-]/.test(text)) return null;

  function component(part) {
    const side = part
      .trim()
      .match(/^([NSEW])?\s*([+-]?)\s*([\d.][\d. °'":]*)([NSEW])?$/);
    if (!side) return null;
    const [, prefix, sign, body, suffix] = side;
    if (prefix && suffix) return null;
    const dir = prefix || suffix;
    if (dir && sign && (sign === "-") !== /[SW]/.test(dir)) return null;
    const raw = body.trim();
    const decimal = raw.match(/^(\d{1,3}(?:\.\d+)?|\.\d+)\s*°?$/);
    let value;
    if (decimal) value = Number(decimal[1]);
    else {
      const dms = raw.match(
        /^(\d{1,3})(?:\s*°\s*|\s*:\s*|\s+)(\d{1,2}(?:\.\d+)?)(?:(?:\s*'\s*|\s*:\s*|\s+)(\d{1,2}(?:\.\d+)?)\s*"?|\s*'?)$/,
      );
      if (!dms || (dms[3] && dms[2].includes("."))) return null;
      const minutes = Number(dms[2]),
        seconds = Number(dms[3] || 0);
      if (minutes >= 60 || seconds >= 60) return null;
      value = Number(dms[1]) + minutes / 60 + seconds / 3600;
    }
    return {
      value: sign === "-" || (dir && /[SW]/.test(dir)) ? -value : value,
      dir,
    };
  }

  function pair(a, b) {
    const first = component(a),
      second = component(b);
    if (!first || !second) return null;
    const reverse =
      /[EW]/.test(first.dir || "") && /[NS]/.test(second.dir || "");
    const [lat, lon] = reverse ? [second, first] : [first, second];
    if (
      /[EW]/.test(lat.dir || "") ||
      /[NS]/.test(lon.dir || "") ||
      Math.abs(lat.value) > 90 ||
      Math.abs(lon.value) > 180
    )
      return null;
    return [lat.value, lon.value];
  }
  const halves = text.split(/[,;/]/);
  if (halves.length === 2) return pair(...halves);
  if (halves.length !== 1) return null;
  // Unmarked groups of three to five numbers can shift minutes into longitude.
  if (/^[+\-\d. ]+$/.test(text) && ![2, 6].includes(text.split(" ").length))
    return null;
  const guesses = [];
  for (let i = 1; i < text.length; i++) {
    if (
      text[i] !== " " &&
      (text[i - 1] === " " ||
        !/[NSEW]/.test(text[i - 1] + text[i]) ||
        text[i + 1] === " ")
    )
      continue;
    const result = pair(text.slice(0, i), text.slice(i));
    if (
      result &&
      !guesses.some((p) => p[0] === result[0] && p[1] === result[1])
    )
      guesses.push(result);
  }
  return guesses.length === 1 ? guesses[0] : null;
}
