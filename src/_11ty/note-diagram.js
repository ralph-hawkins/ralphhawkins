/* THE STRUCTURE DRAWING BEHIND A WEEK NOTE
   ------------------------------------------------------------------------
   Each week note gets a drawing made from its own structure, in a pale tint
   behind the writing, so a reader can see the size and shape of a note
   before reading it.

   It is a grid of square cells, six across. One row is one paragraph, in
   reading order. One cell is one sentence, and every cell holds a
   right-angled triangle: both legs and the hypotenuse. How many hash lines
   run inside that triangle, parallel to the hypotenuse, is how long the
   sentence is — see FAN_BANDS.

   The right angle turns with the cell's position in the grid, not with the
   writing: (row + column) modulo four, clockwise from the top left. One step
   along a row and one step down a column, so neighbours meet on opposite
   corners and the cells step against each other.

   A subheading is not a row. It leaves a gap between two runs of rows, and
   that gap is the one piece of the drawing the stylesheet sets rather than
   the geometry — see runsOf.

   So a drawing is as tall as the note has paragraphs, as full across as its
   paragraphs have sentences, and its texture is where the long sentences
   fall.

   WHY THIS READS THE RENDERED HTML AND NOT THE MARKDOWN
   Six posts set their images with a Nunjucks macro, which is still a bare
   {{ image(...) }} call in the Markdown — so the source cannot tell a figure
   from a paragraph, and only the rendered page can. The scan below reads
   structure and never rewrites it, which is the part of HTML-by-regex that
   goes wrong.

   It is given the post's body and scans from .post-content, the same marker
   excerpt.js uses. That matters: a whole page would hand it the footer's
   lists and the running head's paragraphs, and both are rows by the rules
   above. The colophon inside the body would count for nothing either way —
   it is a heading and a <dl> — but the furniture outside it would not.

   WHY IT IS DRAWN IN TWELFTHS OF A CELL
   One drawing serves both cell sizes, so the stylesheet can set the cell
   from the baseline grid and the number is written once. Twelfths, because a
   fan divides its triangle into one, two, three or four parts and twelve is
   the smallest number all four divide into — so every number in the geometry
   is a whole one. */
const { wordCount, htmlToText } = require("./filters/excerpt.js");

/* READING THE STRUCTURE ------------------------------------------------- */

/* How wide the grid is, in cells. A row shows its first COLUMNS sentences and
   the rest are not drawn.

   Six, because the grid has to be mostly full to read as a drawing rather
   than as graph paper. Across the site's 762 rows the median has three
   sentences in it and the 90th has five, so twelve columns would leave three
   quarters of every row empty. Six loses 95 sentences of 2,275 — four per
   cent — and doubles the size of every mark. */
const COLUMNS = 6;

// One row of the drawing each.
const ROW_TAGS = new Set(["p", "ul", "ol"]);

/* A heading is not a row. It breaks the grid, leaving one empty row with no
   lines in it, and every level does: the writing's own breaks are what the
   drawing follows, not a particular depth of heading. A blockquote is not
   here either, because the paragraphs inside it are rows like any others. */
const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/* Elements whose whole subtree is apparatus rather than writing. A figure is
   a picture and its caption: it makes no row and no break, so a note with
   images draws the same as one without. */
const SKIPPED_TAGS = new Set(["figure"]);

// Tags that never have a closing tag, so they can never open a subtree.
const VOID_TAGS = new Set(["br", "img", "hr", "input", "meta", "link", "source", "wbr"]);

// An opening or closing tag. The alternation lets an attribute value hold a
// > of its own without ending the match early.
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

// Where the element opened at `from` ends, counting nesting of the same tag.
function endOfElement(html, tag, from) {
  const pattern = new RegExp(`<(/?)${tag}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, "gi");
  pattern.lastIndex = from;
  let depth = 1;
  let match;
  while ((match = pattern.exec(html))) {
    if (match[2].trim().endsWith("/")) continue;   // a self-closing tag opens nothing
    depth += match[1] ? -1 : 1;
    if (depth === 0) return pattern.lastIndex;
  }
  return html.length;
}

/* Where the writing starts. The same literal excerpt.js matches, and the same
   reason to keep the class name: everything outside it is furniture. */
const BODY_MARKER = '<div class="post-content">';

/* The sentences of a piece of HTML, as a word count each.

   A sentence ends at a full stop, question mark or exclamation mark followed
   by a space or the end of the text. That counts an abbreviation or a decimal
   as two sentences now and again. Accepted: no sentence count is printed
   anywhere, so nothing on the page can disagree with it, and one mark out of
   place in a texture is not a fault a reader can see.

   Words are counted by the colophon's own counter, so a note's sentences add
   up to the number its Words row prints. */
function sentenceWords(html) {
  const text = htmlToText(html);
  if (!text) return [];
  return text
    .split(/(?<=[.!?])["')\]]?\s+/)
    .map((sentence) => wordCount(sentence))
    .filter((words) => words > 0);
}

/* A list counts its items, not its punctuation: the items are rarely written
   as sentences, so the whole list would otherwise come to one mark however
   many things were in it. Each item contributes at least one. */
function listSentences(html) {
  const items = [];
  const open = /<li\b[^>]*>/gi;
  let match;
  while ((match = open.exec(html))) {
    const end = endOfElement(html, "li", open.lastIndex);
    const words = sentenceWords(html.slice(match.index, end));
    if (words.length) items.push(...words);
    open.lastIndex = end;
  }
  return items;
}

/* A break row says something only between two rows of writing. One at the top
   would hold the first row off the rule under the running head, which is the
   one place the drawing has to land exactly; one at the foot would hang below
   the writing; and two together would open a gap wider than a new section
   earns. */
function tidy(rows) {
  const out = [];
  for (const row of rows) {
    if (row === null && (out.length === 0 || out[out.length - 1] === null)) continue;
    out.push(row);
  }
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}

/* The rows of a note: one per paragraph, in reading order. Each is a list of
   word counts, one per sentence, and a break row is null.

   Scoped to the body if the marker is there, and the whole string if it is
   not — which is what a body on its own looks like. That scoping is
   load-bearing: pointed at a whole page this counts the footer's lists and
   the running head's paragraphs as writing. */
function rowsFromHtml(input) {
  const start = input.indexOf(BODY_MARKER);
  const html = start === -1
    ? input
    : input.slice(start + BODY_MARKER.length, endOfElement(input, "div", start + BODY_MARKER.length) - "</div>".length);
  const rows = [];
  // A list belongs to the paragraph it follows, so the row stays open until
  // something that is not a list comes along.
  let openParagraph = false;
  let match;
  TAG.lastIndex = 0;
  while ((match = TAG.exec(html))) {
    const [whole, closing, rawTag, attributes] = match;
    const tag = rawTag.toLowerCase();
    if (closing || VOID_TAGS.has(tag) || attributes.trim().endsWith("/")) continue;

    const classes = (attributes.match(/class\s*=\s*"([^"]*)"/) || [])[1] || "";
    const after = match.index + whole.length;

    // The footnotes are apparatus about the whole post, and a figure is a
    // picture with a caption. Neither is writing the note is made of, and
    // stepping over a figure leaves the open paragraph open: an image between
    // a paragraph and its list does not separate them.
    if ((tag === "section" && /\bfootnotes\b/.test(classes)) || SKIPPED_TAGS.has(tag)) {
      TAG.lastIndex = endOfElement(html, tag, after);
      continue;
    }

    if (HEADING_TAGS.has(tag)) {
      rows.push(null);
      openParagraph = false;
      continue;
    }

    if (!ROW_TAGS.has(tag)) continue;

    const end = endOfElement(html, tag, after);
    const block = html.slice(match.index, end);
    const sentences = tag === "p" ? sentenceWords(block) : listSentences(block);
    TAG.lastIndex = end;
    if (sentences.length === 0) continue;

    if (tag === "p") {
      rows.push(sentences);
      openParagraph = true;
      continue;
    }

    // A list with no paragraph before it is a row of its own.
    if (openParagraph) rows[rows.length - 1].push(...sentences);
    else rows.push(sentences);
    openParagraph = false;
  }
  return tidy(rows);
}

/* DRAWING IT ------------------------------------------------------------ */

/* The drawing's own unit: a twelfth of a cell. See the head of this file. */
const SUB = 12;

/* How long a sentence has to be to earn another line in its fan. Under 8
   words is the bare triangle, then one hash, then two, and over 16 words is
   three.

   Measured off the 2,180 sentences the drawing shows. 8 is their quarter
   point and 12 is their median, and both of those fall out of the arithmetic
   whatever the top band is set to — only the third number was a choice. 16
   leaves the densest fan on a third of cells, so a page still reads as
   hatched, with no fan rarer than a fifth; 60 of the 62 notes use all four.

   These are fixed numbers rather than a measurement taken at build time. A
   drawing that quietly changed meaning for old notes as new ones were
   written would be worse than one that is a little out of date. */
const FAN_BANDS = [8, 12, 16];

/* How many parts the fan cuts its triangle into: the hypotenuse, and a hash
   line for each part under it. One to four. */
function divisionsFor(words) {
  let divisions = 1;
  for (const band of FAN_BANDS) if (words > band) divisions++;
  return divisions;
}

/* One cell. `corner` is which corner holds the right angle, clockwise from
   the top left, and `size` is the cell's side in whatever unit the caller is
   working in.

   The two legs are drawn as one right angle, then the fan from the smallest
   line out to the hypotenuse. Every leg is a whole number: size is a
   multiple of twelve and the fan divides it by one, two, three or four. */
function cellPath(x, y, size, corner, divisions) {
  const right = corner === 1 || corner === 2;
  const bottom = corner === 2 || corner === 3;
  const ox = right ? x + size : x;
  const oy = bottom ? y + size : y;
  const sx = right ? -1 : 1;
  const sy = bottom ? -1 : 1;
  const parts = [`M${ox + sx * size} ${oy}H${ox}V${oy + sy * size}`];
  for (let k = 1; k <= divisions; k++) {
    const leg = (size * k) / divisions;
    parts.push(`M${ox} ${oy + sy * leg}L${ox + sx * leg} ${oy}`);
  }
  return parts.join("");
}

/* A note's rows, split into runs of rows that touch. A break row is the gap
   between two runs and is not drawn.

   The gap is one baseline unit, and it cannot be part of the geometry: a
   baseline unit is a sixth of the desktop's 96px cell and a quarter of the
   phone's 52px one, so no single fraction of a cell is one unit at both
   sizes. Each run is its own SVG instead, and the stylesheet spaces them —
   see .note-diagram svg + svg in diagram.css. `first` is the run's position
   in the whole note, which is what keeps the corner turning across a gap. */
function runsOf(rows) {
  const runs = [];
  let run = null;
  rows.forEach((sentences, index) => {
    if (sentences === null) { run = null; return; }
    if (!run) { run = { first: index, rows: [] }; runs.push(run); }
    run.rows.push(sentences);
  });
  return runs;
}

/* One run's cells, as a list of subpaths. `top` offsets the run down the
   page, which only the Open Graph card needs — on the page each run is its
   own SVG and starts at zero. */
function runPath(run, size, top = 0) {
  const parts = [];
  run.rows.forEach((sentences, row) => {
    sentences.slice(0, COLUMNS).forEach((words, column) => {
      parts.push(cellPath(column * size, top + row * size, size,
        (run.first + row + column) % 4, divisionsFor(words)));
    });
  });
  return parts;
}

/* The drawing for one post, from the rendered body of its page.

   One SVG per run, with no width or height on it: the viewBox gives each its
   shape and the stylesheet sets the width, so the cell size is written once,
   beside the baseline grid it has to agree with.

   A note with nothing countable in it gets no drawing rather than an empty
   box. */
function noteDiagram(content) {
  if (!content) return "";
  const runs = runsOf(rowsFromHtml(String(content)));
  if (runs.length === 0) return "";
  const svgs = runs.map((run) =>
    `<svg viewBox="0 0 ${COLUMNS * SUB} ${run.rows.length * SUB}">`
    + `<path d="${runPath(run, SUB).join("")}"/></svg>`).join("");
  // Two boxes, not one. The outer is the clip and is pinned to the rule and
  // the colophon rule; the inner is what drifts as the reader scrolls, and it
  // has to be a box of its own or moving it would move the clip with it.
  // See .note-diagram__drift in diagram.css.
  // The column count goes out as a custom property because the stylesheet is
  // what turns cells into pixels: it needs to know how many to multiply by,
  // and COLUMNS is named here and nowhere else.
  return `<div class="note-diagram" aria-hidden="true" style="--diagram-columns:${COLUMNS}">`
    + `<div class="note-diagram__drift">${svgs}</div></div>`;
}

/* The drawing for the Open Graph card, as a list of subpaths in pixels.

   Satori wants an element tree rather than a string of HTML, and it does not
   render a path of several subpaths the way a browser does — handed one it
   draws a row of boxes. So the card gets the subpaths and makes an element
   of each.

   The card has no stylesheet to scale twelfths up or to space the runs, so
   it is given its cell and its gap and gets whole pixels back. Rows past the
   card's height are dropped: a card shows the top of a note, and the last row
   runs off the bottom edge the way the drawing runs off the right. */
function diagramGeometry(rows, cell, gap, height) {
  const parts = [];
  let top = 0;
  for (const run of runsOf(rows)) {
    if (top >= height) break;
    parts.push(...runPath(run, cell, top));
    top += run.rows.length * cell + gap;
  }
  return parts;
}

module.exports = { noteDiagram, rowsFromHtml, diagramGeometry, COLUMNS, SUB };
