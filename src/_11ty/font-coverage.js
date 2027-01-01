// Fail the build if a page uses a character the subset faces cannot set.
//
// The faces are subset to the characters the site can set (see
// tools/subset-fonts.py). A character outside that set is drawn in Arial.
// At poster size a wrong letter is obvious -- that is how the O-diaeresis in
// one title was caught -- but at body size it is a slightly different grey
// that nobody notices for weeks. This turns that into a build failure.
//
// What it checks is the union of the three faces, read from the manifest the
// subsetting script writes. It cannot tell which weight sets a given
// character without a CSS engine, so a character held by two faces and not
// the third would pass. The three differ by one character, so that gap is one
// glyph wide.
//
// To let a new character through, add it to CHARS in tools/subset-fonts.py
// and re-run the script on a full face from git history. Do not add it to
// ALLOWED below unless the face genuinely cannot hold it.

const fs = require("fs");
const path = require("path");

const MANIFEST = path.join(__dirname, "font-coverage.json");

// Characters no subset can cover, each for its own reason. These are not
// failures: the browser falls back for them today and did before the faces
// were subset.
const ALLOWED = new Map([
  ["\t", "tab, not set"],
  ["\n", "newline, not set"],
  ["\r", "carriage return, not set"],
  // Volksans lists this in its cmap but maps it to a blank glyph, so it has
  // never been settable. It appears ~250 times across the post bodies.
  ["\u2011", "non-breaking hyphen: not in Volksans, maps to a blank glyph"],
  // A format character the shaper consumes; it has no glyph in any font.
  ["\uFE0E", "variation selector-15, consumed by the shaper"],
]);

// Emoji and the symbol blocks around them are deliberately left to the
// system emoji font, which is what a reader expects to see. Checked as
// ranges because there is no point listing them.
const FALLBACK_RANGES = [
  [0x1f000, 0x1ffff], // emoji, pictographs, symbols
  [0x2600, 0x27bf],   // misc symbols and dingbats
  [0xfe00, 0xfe0f],   // variation selectors
];

function isFallbackRange(cp) {
  return FALLBACK_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);
}

// The named entities a markdown pipeline can emit. Numeric ones are handled
// below. An entity left undecoded would read as its own ASCII characters and
// slip through the check, which is the one way this could miss something.
const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  hellip: "\u2026", mdash: "\u2014", ndash: "\u2013", shy: "\u00ad",
  lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d",
  sbquo: "\u201a", bdquo: "\u201e", laquo: "\u00ab", raquo: "\u00bb",
  pound: "\u00a3", euro: "\u20ac", copy: "\u00a9", reg: "\u00ae",
  trade: "\u2122", deg: "\u00b0", times: "\u00d7", divide: "\u00f7",
  plusmn: "\u00b1", minus: "\u2212", middot: "\u00b7", bull: "\u2022",
  sect: "\u00a7", para: "\u00b6", dagger: "\u2020", Dagger: "\u2021",
  permil: "\u2030", prime: "\u2032", Prime: "\u2033",
  thinsp: "\u2009", ensp: "\u2002", emsp: "\u2003",
  frac12: "\u00bd", frac14: "\u00bc", frac34: "\u00be",
  larr: "\u2190", rarr: "\u2192", uarr: "\u2191", darr: "\u2193",
  harr: "\u2194", crarr: "\u21b5",
};

// An entity the table does not know would survive as its own ASCII
// characters -- "&thinsp;" reads as eight harmless letters -- and the
// character it stands for would never be checked. That is the one way this
// could miss something, so an unknown name is collected and reported rather
// than passed over. Unknowns are gathered inside the replace, not by
// re-scanning the result, because "&amp;thinsp;" correctly decodes to the
// literal text "&thinsp;" and is not an entity at all.
function decodeEntities(text, unknown) {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body) => {
    if (body[0] === "#") {
      const cp = body[1] === "x" || body[1] === "X"
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : whole;
    }
    if (Object.prototype.hasOwnProperty.call(NAMED, body)) return NAMED[body];
    if (unknown) unknown.add(body);
    return whole;
  });
}

// The text a reader sees. Script and style hold code, comments hold nothing,
// and an attribute is not painted in the page's face -- the inline SVG
// favicon lives in one, and its markup would otherwise be checked as text.
function renderedText(html, unknown) {
  return decodeEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]*>/g, " "),
    unknown
  );
}

function htmlFiles(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) htmlFiles(full, found);
    else if (entry.name.endsWith(".html")) found.push(full);
  }
  return found;
}

// A short piece of the line the character sits on, so the offender can be
// found in the source without searching for an invisible difference.
function context(text, index) {
  const start = Math.max(0, index - 30);
  const snippet = text.slice(start, index + 30).replace(/\s+/g, " ").trim();
  return snippet;
}

function checkCoverage(outputDir) {
  if (!fs.existsSync(MANIFEST)) {
    throw new Error(
      `[font-coverage] ${MANIFEST} is missing. Run: ` +
      `python3 tools/subset-fonts.py --manifest src/fonts/volksans`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const covered = new Set(manifest.codepoints);

  const offenders = new Map(); // character -> { pages: Set, sample: string }
  const unknownEntities = new Map(); // name -> Set of pages
  let pages = 0;
  const seen = new Set();

  for (const file of htmlFiles(outputDir)) {
    pages += 1;
    const unknown = new Set();
    const text = renderedText(fs.readFileSync(file, "utf8"), unknown);
    for (const name of unknown) {
      if (!unknownEntities.has(name)) unknownEntities.set(name, new Set());
      unknownEntities.get(name).add(path.relative(outputDir, file));
    }
    for (const ch of text) {
      if (seen.has(ch)) {
        // still record the page, so the report names every page that has it
        const hit = offenders.get(ch);
        if (hit) hit.pages.add(path.relative(outputDir, file));
        continue;
      }
      seen.add(ch);
      const cp = ch.codePointAt(0);
      if (covered.has(cp) || ALLOWED.has(ch) || isFallbackRange(cp)) continue;
      offenders.set(ch, {
        pages: new Set([path.relative(outputDir, file)]),
        sample: context(text, text.indexOf(ch)),
      });
    }
  }

  return { pages, characters: seen.size, offenders, unknownEntities };
}

module.exports = { checkCoverage };
