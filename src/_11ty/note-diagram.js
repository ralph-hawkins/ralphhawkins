/* THE STRUCTURE DRAWING BEHIND A WEEK NOTE
   ------------------------------------------------------------------------
   Each week note gets a drawing made from its own structure, in pale grey
   outlines behind the writing, so a reader can see the size and shape of a
   note before reading it.

   A row is a section: the writing before the first ## is row one, and every
   ## after that opens another. A ### stays in its parent's row. A cell is one
   block of writing in that row — a paragraph, a list, or a quotation — and
   holds a fan of nested right-angled triangles, one triangle for every twelve
   words. So a row's length is how much a section says and a cell's density is
   how long a block is.

   WHY THIS READS THE RENDERED HTML AND NOT THE MARKDOWN
   Six posts set their images with a Nunjucks macro, which is still a bare
   {{ image(...) }} call in the Markdown — so the source cannot tell a figure
   from a paragraph, and only the rendered page can. The scan below reads
   structure and never rewrites it, which is the part of HTML-by-regex that
   goes wrong.

   It is given the post's body and scans from .post-content, the same marker
   excerpt.js uses. That matters: a whole page would hand it the footer's
   lists and the running head's paragraphs, and both are cells by the rules
   above. The colophon inside the body would count for nothing either way — it
   is a heading and a <dl> — but the furniture outside it would not.

   The geometry is drawn twice, once per cell size, because every value in it
   has to be a whole number of pixels at both — see CELL below. */
const { wordCount } = require("./filters/excerpt.js");

/* The side of a cell: four body lines, so the drawing sits on the rhythm the
   writing sets.

   MUST MATCH --space-line in src/css/variables.css, which is 1.625rem (26px)
   below 600px and 2rem (32px) from 600px. Four times each is the pair below.
   There is a matching note beside those values. Nothing scales one drawing to
   the other size: a scaled 104 is not a whole number of pixels at 128. */
const CELL = { small: 104, large: 128 };

/* One triangle for every twelve words, rounded, and never fewer than one. */
const WORDS_PER_TRIANGLE = 12;

/* How close two diagonals may come, measured at right angles to them and from
   the middle of one stroke to the middle of the next. Packed tighter than
   this they stop reading as lines. */
const MIN_DIAGONAL_GAP = 4;

/* Below the site's one breakpoint the viewport is at most 599px wide and a
   row starts at the screen edge, so 599px of it can ever be seen: five whole
   cells of 104px and part of a sixth. Cells after that cannot be reached at
   this size, so the small drawing stops there.

   The row used to start --page-margin-left in, which left 549px — five whole
   cells and part of a sixth as well, so the cap did not move when the
   drawing did on 2026-12-10.

   The large drawing is not capped. A viewport above the breakpoint has no
   upper bound, and a row that stopped short would under-report the note on a
   wide screen.

   Re-derive this if the breakpoint or the drawing's left edge moves. */
const MAX_SMALL_CELLS = 6;

/* The limit on the number of triangles in a cell.

   The diagonals of a cell are the lines x + y = L, so the distance between
   two of them measured at right angles is the difference in L over root two.
   The legs are rounded to whole pixels, so what sets the real spacing is the
   smallest gap between consecutive legs, not the average. Worked out rather
   than written down, so it follows the cell size. */
function triangleLimit(side) {
  let limit = 1;
  for (let n = 1; n <= side; n++) {
    let smallest = Infinity;
    let previous = 0;
    for (let k = 1; k <= n; k++) {
      const leg = Math.round((side * k) / n);
      smallest = Math.min(smallest, leg - previous);
      previous = leg;
    }
    if (smallest / Math.SQRT2 >= MIN_DIAGONAL_GAP) limit = n;
  }
  return limit;
}

const TRIANGLE_LIMIT = {
  [CELL.small]: triangleLimit(CELL.small),
  [CELL.large]: triangleLimit(CELL.large),
};

function trianglesFor(words, side) {
  const wanted = Math.max(1, Math.round(words / WORDS_PER_TRIANGLE));
  return Math.min(TRIANGLE_LIMIT[side], wanted);
}

/* READING THE STRUCTURE ------------------------------------------------- */

// One block of writing each. A heading, a rule, a figure or a caption is not.
const CELL_TAGS = new Set(["p", "ul", "ol", "blockquote"]);

// Elements whose whole subtree is apparatus rather than writing.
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

// The rows of a note, each one a list of word counts: one number per cell.
function rowsFromHtml(input) {
  // Scoped to the body if the marker is there, and the whole string if it is
  // not — which is what a body on its own looks like.
  const start = input.indexOf(BODY_MARKER);
  const html = start === -1
    ? input
    : input.slice(start + BODY_MARKER.length, endOfElement(input, "div", start + BODY_MARKER.length) - "</div>".length);
  const rows = [];
  let row = null;
  let match;
  TAG.lastIndex = 0;
  while ((match = TAG.exec(html))) {
    const [whole, closing, rawTag, attributes] = match;
    const tag = rawTag.toLowerCase();
    if (closing || VOID_TAGS.has(tag) || attributes.trim().endsWith("/")) continue;

    const classes = (attributes.match(/class\s*=\s*"([^"]*)"/) || [])[1] || "";
    const after = match.index + whole.length;

    // The footnotes are apparatus about the whole post, and a figure is a
    // picture with a caption. Neither is writing the note is made of.
    if ((tag === "section" && /\bfootnotes\b/.test(classes)) || SKIPPED_TAGS.has(tag)) {
      TAG.lastIndex = endOfElement(html, tag, after);
      continue;
    }

    // A ## opens a row. A ### is inside its section's <section> and keeps its
    // parent's row, so only .note-section counts.
    if (tag === "section") {
      if (/\bnote-section\b/.test(classes)) rows.push((row = []));
      continue;
    }

    if (CELL_TAGS.has(tag)) {
      const end = endOfElement(html, tag, after);
      // The writing before the first ## has no section of its own.
      if (!row) rows.push((row = []));
      // The same count the colophon's Words row uses, so the two agree.
      row.push(wordCount(html.slice(match.index, end)));
      TAG.lastIndex = end;
    }
  }
  // A section with no blocks of writing in it has no row.
  return rows.filter((cells) => cells.length > 0);
}

/* DRAWING IT ------------------------------------------------------------ */

/* Every triangle in a cell shares the right-angle corner, so the legs of the
   smaller ones lie exactly under the legs of the largest. What is drawn is
   the two full legs once, and then one diagonal per triangle — the same lines
   on screen, in about a third of the bytes.

   The corner turns by position so the drawing does not read as a grid of the
   same mark: (row + cell) modulo four, from the top left clockwise. */
function cellPath(column, rowIndex, side, triangles) {
  const x = column * side;
  const y = rowIndex * side;
  const corner = (rowIndex + column) % 4;
  const left = corner === 1 || corner === 2;      // corner on the cell's right edge
  const bottom = corner === 2 || corner === 3;    // corner on the cell's bottom edge
  const ox = left ? x + side : x;
  const oy = bottom ? y + side : y;
  const sx = left ? -1 : 1;
  const sy = bottom ? -1 : 1;

  // The two legs, as one right angle: along the top edge, then down the side.
  const parts = [`M${ox + sx * side} ${oy}H${ox}V${oy + sy * side}`];
  for (let k = 1; k <= triangles; k++) {
    const leg = Math.round((side * k) / triangles);
    parts.push(`M${ox} ${oy + sy * leg}L${ox + sx * leg} ${oy}`);
  }
  return parts.join("");
}

/* One <path> for the whole drawing, in whole numbers.

   The half pixel that makes the horizontal and vertical strokes sharp is one
   transform on the path rather than part of every number: a 1px line is only
   crisp when its middle sits on a half pixel. That also keeps the numbers
   short. The box is a pixel over the drawing in each direction, which is the
   half pixel at each end of the outermost stroke. */
function svgFor(rows, side, maxCells, className) {
  if (rows.length === 0) return "";
  const columns = Math.min(Math.max(...rows.map((cells) => cells.length)), maxCells);
  const width = columns * side + 1;
  const height = rows.length * side + 1;
  const path = rows
    .map((cells, r) =>
      cells
        .slice(0, maxCells)
        .map((words, c) => cellPath(c, r, side, trianglesFor(words, side)))
        .join("")
    )
    .join("");
  return `<svg class="${className}" width="${width}" height="${height}" `
    + `viewBox="0 0 ${width} ${height}"><path transform="translate(.5 .5)" d="${path}"/></svg>`;
}

/* The drawing for one post, from the rendered body of its page. Both sizes
   are in the HTML and the stylesheet shows one; see src/css/diagram.css.

   A note with nothing countable in it gets no drawing rather than an empty
   box. */
function noteDiagram(content) {
  if (!content) return "";
  const rows = rowsFromHtml(String(content));
  if (rows.length === 0) return "";
  // Two boxes, not one. The outer is the clip and is pinned to the rule and
  // the colophon rule; the inner is what drifts as the reader scrolls, and it
  // has to be a box of its own or moving it would move the clip with it.
  // See .note-diagram__drift in diagram.css.
  return '<div class="note-diagram" aria-hidden="true">'
    + '<div class="note-diagram__drift">'
    + svgFor(rows, CELL.small, MAX_SMALL_CELLS, "note-diagram__small")
    + svgFor(rows, CELL.large, Infinity, "note-diagram__large")
    + "</div></div>";
}

/* The drawing's path data on its own, for the Open Graph card.

   The card is built by Satori, which takes an element tree rather than a
   string of HTML, so it wants the `d` and nothing round it. fill, stroke and
   stroke-width are the card's to set: there is no stylesheet behind a card
   the way diagram.css sits behind the page.

   The box is given rather than derived, because the card clips the drawing
   where the viewport clips it on the page. Rows and cells past that box are
   dropped rather than drawn outside it: they would look the same and cost
   bytes. */
function diagramPath(rows, side, width, height) {
  const visible = rows.slice(0, Math.ceil(height / side));
  if (visible.length === 0) return "";
  const maxCells = Math.ceil(width / side);
  return visible
    .map((cells, r) =>
      cells
        .slice(0, maxCells)
        .map((words, c) => cellPath(c, r, side, trianglesFor(words, side)))
        .join("")
    )
    .join("");
}

module.exports = {
  noteDiagram, rowsFromHtml, svgFor, diagramPath, CELL, TRIANGLE_LIMIT, MAX_SMALL_CELLS,
};
