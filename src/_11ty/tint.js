// The page tint's colour, from a date.
//
// The year turns the full hue circle once, backwards from January, so a note
// written in April is green where one written in October is pink, and the two
// can be told apart at a glance without anyone having to learn a code.
//
//   turn = 360 * (day of year - 1) / days in the year
//   hue  = HUE_START - turn
//
// Lightness and chroma hold still at 91% and 0.045; only the hue moves. That
// is what makes a year of notes read as one set rather than as a palette. Both
// values live in variables.css, where the stylesheet can see them.
//
// This file is the one home for HUE_START. css-bundle.js substitutes it into
// --tint-hue-start, and the stylesheet does the subtraction, so the number is
// never written twice. The Open Graph card reads hue() and hex() from here for
// the same reason: a card and its page cannot disagree about a post's colour
// if neither holds its own copy of the arithmetic.
//
// Dates are pinned to Europe/London, as every display filter in
// date-filters.js is. Without that a post published just after midnight UTC
// could print one date and take the colour of another.

const { DateTime } = require("luxon");

// January's hue, and the only number here anybody chose.
const HUE_START = 250;

// Luxon answers both of these, so there is no leap-year arithmetic to get
// wrong: ordinal is the day of the year counting from 1, and daysInYear is
// 365 or 366.
function turn(date) {
  const d = DateTime.fromJSDate(date).setZone("Europe/London");
  return Math.round((360 * (d.ordinal - 1)) / d.daysInYear);
}

// Whole degrees. Two days a year apart in hue by less than a degree are the
// same colour to look at, and a whole number keeps the markup tidy.
//
// Returned in [0, 360). The stylesheet does not need this — a negative hue is
// a legal angle and wraps — but Satori and the contrast checks do.
function hue(date) {
  return (((HUE_START - turn(date)) % 360) + 360) % 360;
}

// oklch(91% 0.045 h) as sRGB, for the two places that cannot take an oklch():
// the fallback for a browser that does not know the function, and the Open
// Graph card, which Satori renders.
//
// Hues around 251 to 284 — the turn of the year — sit a shade outside sRGB.
// The worst channel overshoots by under 3 of 255, so clamping is what a
// browser's own gamut mapping would do and loses nothing anybody can see.
function hex(date, lightness = 0.91, chroma = 0.045) {
  const h = (hue(date) * Math.PI) / 180;
  const a = chroma * Math.cos(h);
  const b = chroma * Math.sin(h);

  // OKLab to LMS, cubed back out of the cube root the space is built on.
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

  // LMS to linear sRGB.
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];

  const channel = (v) => {
    const encoded = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    const byte = Math.round(Math.min(1, Math.max(0, encoded)) * 255);
    return byte.toString(16).padStart(2, "0");
  };

  return "#" + linear.map(channel).join("");
}

module.exports = { HUE_START, turn, hue, hex };
