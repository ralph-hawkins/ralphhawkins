// Build-time Open Graph images (1200x630) for week notes and the homepage.
//
// One card: the top of the post it links to. The page's left gutter, with the
// post date above and the week note number beside the title, and the title
// itself set as large as what is left of the sheet will hold it.
//
// The card is rendered in one pass: type on a flat sheet. See the furniture
// section below for what the gutter costs the title, which is the trade the
// whole layout turns on.
const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");
const { fontMetrics } = require("./font-metrics.js");
// The same two modules the page's poster reads the date and the number from,
// so a card and the page it links to cannot disagree about either.
const { postVersion } = require("./post-versions.js");
const { dateNumeric } = require("./filters/date-filters.js");
const { rowsFromHtml, diagramGeometry } = require("./note-diagram.js");

const WIDTH = 1200;
const HEIGHT = 630;
const SRC_DIR = path.join(__dirname, "..");
const POSTS_DIR = path.join(SRC_DIR, "posts", "weeknotes");
const FONT_PATH = path.join(SRC_DIR, "fonts", "volksans", "volksans-SemiBold.woff");
const metrics = fontMetrics(FONT_PATH);

const SUBSTITUTES = new Map([
  [0x2011, "-"],  // non-breaking hyphen
  [0x2012, "-"],  // figure dash
  [0x2212, "-"],  // minus sign
  [0x00a0, " "],  // non-breaking space
]);

function drawable(text) {
  let out = "";
  for (const char of text) {
    const swapped = SUBSTITUTES.get(char.codePointAt(0)) ?? char;
    for (const c of swapped) {
      if (metrics.supports(c.codePointAt(0))) out += c;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

// Where a line is allowed to break, as CSS sees it: between words at a space,
// and after a hyphen inside a word. The second one is not a nicety —
// "Self-aware" is one word to a space-split but two pieces to a line breaker,
// and a piece wider than the box can't be broken any further.
function segments(text) {
  const pieces = [];
  for (const word of text.split(" ")) {
    // the hyphen stays on the piece it ends; the piece after it opens a line
    // with no space in front of it
    word.split(/(?<=-)/).forEach((piece, i) => {
      pieces.push({ text: piece, space: i === 0 && pieces.length > 0 });
    });
  }
  return pieces;
}

// Greedy wrap, the same one Satori will perform, counted rather than guessed.
//
// It hands back the lines and not just how many there are, because the height
// budget is now measured in ink: what the first line rises to and what the
// last one falls to depend on which words ended up on them.
function wrapLines(text, fontSize, width) {
  const space = metrics.width(" ", fontSize);
  const lines = [[]];
  let used = 0;
  for (const piece of segments(text)) {
    const gap = piece.space ? space : 0;
    const w = metrics.width(piece.text, fontSize);
    if (used > 0 && used + gap + w > width) { lines.push([piece.text]); used = w; }
    else { lines[lines.length - 1].push(piece.text); used += gap + w; }
  }
  return lines.map((pieces) => pieces.join(" "));
}

function lineCount(text, fontSize, width) {
  return wrapLines(text, fontSize, width).length;
}

// Balanced wrapping, since Satori has no text-wrap: balance. Greedy wrapping
// fills each line to the brim and leaves whatever is left on the last one,
// which is how titles ended up with a single orphaned word under a full line.
// Narrowing the box until one more pixel off would cost an extra line gives
// the same number of lines with the text spread evenly across them.
function balancedWidth(text, fontSize, maxWidth) {
  const target = lineCount(text, fontSize, maxWidth);
  if (target < 2) return maxWidth;
  // The box can never usefully go below the widest piece that has nowhere to
  // break: past that the text overflows instead of wrapping, and the search
  // would read the unchanged line count as room to keep narrowing.
  const floor = Math.max(...segments(text).map((p) => metrics.width(p.text, fontSize)));
  if (lineCount(text, fontSize, floor) <= target) return Math.ceil(floor);
  let tooNarrow = floor;
  let fits = maxWidth;
  while (fits - tooNarrow > 1) {
    const mid = (tooNarrow + fits) / 2;
    if (lineCount(text, fontSize, mid) <= target) fits = mid;
    else tooNarrow = mid;
  }
  return Math.ceil(fits);
}

// THE SHEET, AND THE MARGIN ROUND IT
// ---------------------------------------------------------------------------
// The sheet is the margin and nothing else: 60px inside every edge, so
// 1080 x 510 of a 1200 x 630 card. What the card shares with the page is the
// face it is set in and the baseline its leading snaps to; its width is not
// tied to the page's layout, because the card does not have the page's job.
//
// 60px is the point at which every card in the set gains size against a
// narrower sheet and the margin still reads as a margin.
//
// Satori has no CSS grid, so the title is placed absolutely from these
// numbers.
// The card's grid is the site's grid: half a body line, which is 16px at the
// step the desktop page sets. The structure drawing's cell is 128px, so a cell
// is eight of them — the same relation the page has, where a cell is four
// --space-line and the grid is half a line. That is what lets the title's
// lines and the drawing's cell edges share one lattice.
//
// It was (1.43 * 16 * 1.5) / 8 = 4.29px until 2026-12-10, derived from
// --font-size-base and --line-height-base, neither of which has existed since
// the type rewrite. See THE BASELINE GRID in CLAUDE.md.
const BASELINE = 16;

const CARD_MARGIN = 60;
const SHEET_W = WIDTH - 2 * CARD_MARGIN;
const SHEET_X = CARD_MARGIN;
const SAFE_H = HEIGHT - 2 * CARD_MARGIN;
const INK_BOTTOM = HEIGHT - CARD_MARGIN;

// THE STRUCTURE DRAWING
// ---------------------------------------------------------------------------
// The same drawing that sits behind the note, from the same rows: og-images.js
// reads the built page and hands it to note-diagram.js, so a card and its page
// cannot disagree about a note's shape.
//
// It starts at the sheet's top left corner and runs off the bottom and right
// edges of the card, which is the page's arrangement — there the drawing is
// anchored to the page margin and cut by the viewport. So the margin holds on
// two sides and the drawing bleeds past the other two.
//
// The cell is one size for every card, rather than fitted to each post. A
// drawing scaled per post would make every card's cell a different size and
// the set would stop looking like a set — the same argument that fixes the
// gutter furniture at 40px.
//
// 192px is twelve of the card's 16px baselines and twice the page's desktop
// cell, so the title's lines and the drawing's cell edges share one lattice.
// Six cells is 1,152px against the 1,140px of drawing area, which is what
// makes the drawing bleed past the right edge the way it does on the page.
// It is also a whole number of twelfths, so every leg of every fan lands on
// a whole pixel here as it does on the page.
const DIAGRAM_CELL = 192;

// The gap a subheading leaves, as on the page: one baseline unit. The page
// gets it from the stylesheet; a card has none, so it is passed in.
const DIAGRAM_GAP = BASELINE;
const DIAGRAM_X = CARD_MARGIN;
const DIAGRAM_Y = CARD_MARGIN;
const DIAGRAM_W = WIDTH - CARD_MARGIN;
const DIAGRAM_H = HEIGHT - CARD_MARGIN;
// The same tint as the page, --diagram-stroke in variables.css. It is
// --color-text-secondary at 15% strength over the background. A quarter
// strength, #c4c8cc, failed WCAG 2.2 AA where the gutter's figures cross
// it: FURNITURE_COLOR on it is 4.20:1 against a 4.5:1 floor, where on this
// it is 4.89:1. The title is black on it either way, at 13.55:1.
const DIAGRAM_STROKE = "#d4d7da";

// THE GUTTER
// ---------------------------------------------------------------------------
// The card opens the way the post does: the date on its own line, the week
// note number hanging to the left of the title.
//
// One size for both on every card, rather than sized per card from the title
// beside them. A card is read as a thumbnail, and furniture that changed size
// with the title would make the set look inconsistent at that size.
//
// 40px is derived rather than chosen. The page sets its small type at 16
// against a 72px title, a ratio of 0.222; applied to the size this set of
// titles runs at it gives 40, and at 40 the median title comes out 180px, so
// 0.222 x 180 = 40.0. It is a fixed point rather than a number picked by eye.
//
// What it costs the title, measured across the whole set: the median goes
// 201px to 181px, which is 10.5%, and the worst case 22%. No title gains a
// line at this size or at 32, 48 or 56, so the cost is size and never a
// reflow. Those four sizes cost 8.5%, 10.5%, 13.1% and 17.9% at the median.
// Re-measure before moving it.
const FURNITURE = 40;

// The slot the number sits in, and the gap between it and the title column.
// The gap is 0.3125em of the furniture size, which is --heading-number-gap
// against --font-size-small on the page.
//
// The page measures this slot as the width of "00.00" and the card cannot.
// The page asks for tabular figures, so five characters of "00.00" really is
// the widest number it can print. Volksans' own figures are proportional —
// "5" is 24.0px at this size against "1" at 16.0 — and Satori applies no
// font-variant-numeric, so here the widest five characters are "55.55" at
// 107.20px, 9.60 wider. Four of the widest digit plus a full stop is the real
// ceiling, and it holds every number to 99.99.
const WIDEST_DIGIT = Math.max(...[..."0123456789"].map((d) => metrics.width(d, FURNITURE)));
const SLOT = Math.ceil(4 * WIDEST_DIGIT + metrics.width(".", FURNITURE));
const GUTTER = Math.round(SLOT + 0.3125 * FURNITURE);

// The gap from the date down to the title, 2em of the furniture size — the
// page's --space-line against --font-size-small. Measured ink to ink, which is
// how everything else on this card is measured.
const FURNITURE_GAP = 2 * FURNITURE;

// How far the furniture's ink rises and falls, measured once off every
// character it can contain rather than off each card's own text — so two cards
// with the same title put their date in the same place whatever digits it
// holds, and a date is never placed by the accident of having no tall digit
// in it. 28.80px at 40.
const FURNITURE_INK = metrics.inkExtents("0123456789.");
const FURNITURE_INK_H = (FURNITURE_INK.above + FURNITURE_INK.below) * FURNITURE;

// The gutter figures and the post date are --color-text-secondary on the page,
// a rung lighter than the writing, and they are the same here.
const FURNITURE_COLOR = "#505a5f";

// Where Satori puts the bottom of a line box relative to that line's own
// baseline, in em. With advance widths, kerning and every glyph's ink box now
// read out of the font, this is the one term in the model that the font does
// not answer for — it is the shaper's, not the face's — so it was solved off
// the 57 finished cards instead of assumed: 0.1545, spread 0.019 across the
// set, which is the half-pixel the ink measurement can resolve. It is what
// turns a baseline the fit has chosen into the `top` Satori wants.
const BOX_BELOW_BASELINE = 0.1545;

// Leadings are put on the baseline, so the card's type sits on the site's
// rhythm. Up to the next line, never down to the nearest.
//
// Rounding down shortens the leading, and TITLE_LINE_HEIGHT is already near
// the floor where two lines of a title touch. On a 16px baseline the nearest
// line can be 8px below the wanted leading, which at these sizes is enough to
// close the gap: measured across all 63 cards, nearest-rounding left seven
// titles under 4px of clear space and "Mutually assured limbo" with 1px.
// Rounding up cannot go below the wanted leading at all, and leaves 6px on
// the tightest card. It is also better than the 4.29px baseline this
// replaced, which left two cards at 3px.
const snap = (v) => Math.ceil(v / BASELINE) * BASELINE;

// The leading .page-title carries in src/css/typography.css, so a title sets
// the same way on the card as it does on the page it links to.
//
// Measured floor is 0.906, where the tightest pair of lines across the 53
// titles touches — "You don't always need to go from left to right", whose
// "y" descender lands over a "d" ascender. 0.9 is under that floor and is what
// the poster uses, so the card takes the poster's rather than the page body's:
// at this size the two lines would touch, and the sizes here are large enough
// that a clash is unmistakable. Remeasure if the titles or the face change.
//
// Measuring this needs care: grouping the rendered rows into ink bands and
// taking the smallest gap gives 7px at every leading, because the dot of an
// "i" is its own band a fixed distance above its letters. Bands have to be
// grouped into lines first.
const TITLE_LINE_HEIGHT = 0.95;

// The largest size at which no unbreakable piece overruns the sheet. Advance
// widths scale linearly with size — kerning included, since GPOS values are in
// font units — so this is one division rather than a search.
function sizeByWidth(text, width) {
  const widest = Math.max(...segments(text).map((p) => metrics.width(p.text, 1000))) / 1000;
  return width / widest;
}

// The lines the title will actually be drawn in at this size, in the box it
// will actually be drawn in. Balancing moves words between lines, and the ink
// budget depends on which words end up first and last, so the balance has to
// be applied before the extents are read rather than after the size is fixed.
function linesAt(text, fontSize, boxW) {
  const greedy = lineCount(text, fontSize, boxW);
  const width = greedy > 1 ? balancedWidth(text, fontSize, boxW) : boxW;
  return { lines: wrapLines(text, fontSize, width), width };
}

// The height of the ink a title puts on the card: the first line's rise above
// its baseline, the leading between the baselines, and the last line's fall
// below the last one.
//
// A line box is not ink, and on this card the difference is most of a
// descender — 0.21em, which at 400px type is 84px. Measuring the boxes
// instead gave every title the deepest descender in the face whether it set
// one or not, and left the space above the capitals unusable as well.
function inkHeight(lines, leading, fontSize) {
  return metrics.inkExtents(lines[0]).above * fontSize
    + (lines.length - 1) * leading
    + metrics.inkExtents(lines[lines.length - 1]).below * fontSize;
}

// The biggest the title can be set with its ink inside the margin.
//
// Scanning down from the ceiling and taking the first size that fits is what
// picks the line count, rather than the count being decided first and the
// size fitted to it. It has to be that way round: a long title set over three
// lines takes far larger type than the same title on one, because each line
// is a third as wide, so choosing the count first would cap the size at
// whatever that count allowed. The height a title needs is not monotonic in
// its size — it drops every time a line is saved — so the first fit from the
// top is the largest fit, and scanning is the honest way to find it.
// The box is passed in rather than read off the sheet, because the gutter and
// the date take a bite out of both of its dimensions and the home card — the
// title alone, no furniture — still gets the whole sheet.
function fillSheet(text, boxW, boxH) {
  const oneLine = metrics.inkExtents(text);
  const ceiling = Math.floor(Math.min(
    sizeByWidth(text, boxW),                  // no single piece may overrun
    boxH / (oneLine.above + oneLine.below)    // nor may one line of it
  ));
  for (let size = ceiling; size > 12; size--) {
    const leading = snap(TITLE_LINE_HEIGHT * size);
    const { lines, width } = linesAt(text, size, boxW);
    if (inkHeight(lines, leading, size) <= boxH) return { size, lines, leading, width };
  }
  const size = 12;
  const leading = snap(TITLE_LINE_HEIGHT * size);
  return { size, leading, ...linesAt(text, size, boxW) };
}

// The card's sheet: the site background, flat.
//
// It was this colour under two tints — the page's 20% sheet and the post
// panel's 30% over it, which leave 56% of the disc, so the card drew one
// flat 44% sheet and reached the same place in a single layer. With no disc
// behind them a tint of the background over the background is the
// background, so all three went and the colour is what is left.
const SHEET_COLOR = "#EBEDF0";

// The card's type: the post date, the week note number and the title, in the
// arrangement the page opens with.
//
// Three blocks and no more. The standfirst and a separate week-note label
// stay on the page: these two sit in the gutter rather than in the measure,
// so what a reader sees at thumbnail size is still the title.
//
// No crop. Nothing is clipped to an em box here: the size is solved so the
// words fit, rather than fitted to a target and then cut.
function foreground({ title, date, number, diagram }) {
  const heading = drawable(title);

  // What the title gets. Each piece of furniture is charged for separately,
  // because they are not always both there: the gutter's width is what the
  // number costs and the date's ink and gap are what the date costs. The home
  // card has neither and keeps the whole sheet; a preview draft has a date but
  // no number, so it gives up the line and not the gutter.
  const boxX = SHEET_X + (number ? GUTTER : 0);
  const boxW = SHEET_W - (number ? GUTTER : 0);
  const boxH = SAFE_H - (date ? FURNITURE_INK_H + FURNITURE_GAP : 0);
  // The lines come back balanced. Satori has no text-wrap: balance, and greedy
  // wrapping fills each line to the brim and leaves the remainder on the last
  // one — at this size a single orphaned word is the whole bottom third of the
  // card. Narrowing the box cannot change the count, only where the breaks
  // fall, which is why the fit can balance before it measures.
  const { size, lines, leading, width } = fillSheet(heading, boxW, boxH);

  // The last line's baseline, put where its own deepest glyph lands on the
  // bottom margin, and then the box Satori wants around it.
  const lastBaseline = INK_BOTTOM - metrics.inkExtents(lines[lines.length - 1]).below * size;
  const boxTop = lastBaseline + BOX_BELOW_BASELINE * size - lines.length * leading;

  // The first line's baseline, which is where the week note number sits — as
  // it does on the page, where the figure is dropped onto the title's own
  // first baseline by --number-drop-h1. Inverting the relation above: a box's
  // top plus one leading is its first line's bottom, and the baseline is
  // BOX_BELOW_BASELINE up from there.
  const firstBaseline = boxTop + leading - BOX_BELOW_BASELINE * size;

  // The date's own baseline, put where its ink sits on the top margin.
  //
  // Pinned to the top margin rather than hung a fixed gap above the title.
  // The title is anchored to the bottom margin, so hanging the date off it
  // sinks the pair down the card whenever the title does not fill its box —
  // measured on 19 of 63 cards, as far as 312px down, leaving a band of empty
  // sheet over a date floating in the middle. A card is read as a thumbnail,
  // so the set reading consistently matters more than one card repeating the
  // page exactly.
  //
  // The title's box is still short by this block's ink and the gap, so the gap
  // is now a floor rather than a fixed distance: the title can never come
  // closer than FURNITURE_GAP to the date, and on a card whose title fills its
  // box the two arrangements are identical.
  const dateBaseline = CARD_MARGIN + FURNITURE_INK.above * FURNITURE;

  // A furniture baseline turned into the top Satori wants, by the same term
  // the title uses. The leading is 1, so one line is one em.
  const furnitureTop = (baseline) =>
    baseline + BOX_BELOW_BASELINE * FURNITURE - FURNITURE;

  // Left-aligned on the sheet's left edge, both of them, which is the page's
  // arrangement: a column of figures is read down its left edge. No
  // tabular-nums — Volksans' figures are proportional and the page asks for
  // the tabular set explicitly, but there is one date and one number on a
  // card and nothing for either to line up with, so the feature would buy
  // nothing even if Satori honoured it.
  const furniture = (text, top, boxWidth) => ({
    type: "div",
    props: {
      style: {
        position: "absolute",
        left: SHEET_X,
        top,
        width: boxWidth,
        color: FURNITURE_COLOR,
        fontSize: FURNITURE,
        lineHeight: 1,
      },
      children: text,
    },
  });

  return {
    type: "div",
    props: {
      style: {
        width: WIDTH,
        height: HEIGHT,
        display: "flex",
        position: "relative",
        // The sheet: one element painting its own flat background.
        backgroundColor: SHEET_COLOR,
        fontFamily: "volksans",
      },
      children: [
        // The drawing first, because tree order is paint order in Satori as it
        // is in a browser and everything else goes over it. It is the one
        // thing on the card that does overlap: the title sits on top of it,
        // black on the DIAGRAM_STROKE tint, which measures 13.55:1.
        //
        // An SVG element in the tree, not an <img> holding the drawing as a
        // data URI. Satori renders both, but Sharp will not rasterise an SVG
        // nested inside an SVG — the card came out with no drawing on it at
        // all, and silently, because neither library treats it as an error.
        // Drawn this way it stays vector from here to the PNG and is never
        // rasterised twice.
        ...(diagram ? [{
          type: "svg",
          props: {
            width: DIAGRAM_W,
            height: DIAGRAM_H,
            viewBox: `0 0 ${DIAGRAM_W} ${DIAGRAM_H}`,
            style: { position: "absolute", left: DIAGRAM_X, top: DIAGRAM_Y },
            // One element per subpath. Satori does not render a path of
            // several subpaths the way a browser does — handed one it draws
            // a row of boxes. The half-pixel shift keeps the 1px strokes on
            // the pixel grid, exactly as on the page.
            children: diagram.map((d) => ({
              type: "path",
              props: {
                transform: "translate(.5 .5)",
                d,
                fill: "none",
                stroke: DIAGRAM_STROKE,
                strokeWidth: 1,
              },
            })),
          },
        }] : []),
        // The date, then the number, then the title — tree order, which is
        // paint order in Satori as it is in a browser.
        ...(date ? [furniture(date, furnitureTop(dateBaseline), SHEET_W)] : []),
        ...(number ? [furniture(number, furnitureTop(firstBaseline), GUTTER)] : []),
        {
          type: "div",
          props: {
            style: {
              position: "absolute",
              left: boxX,
              // Bottom-anchored, as the title is on the page. Never centred:
              // that is the one alignment that cannot keep a baseline on the
              // grid. The furniture above it is placed from this anchor rather
              // than the other way round — the title is what the card is for.
              //
              // What it is anchored to is the margin, and by its ink rather
              // than by its line box: a title ending in a descender and one
              // ending in an "n" now come down to the same line on the card,
              // where before they differed by a fifth of an em — 84px at the
              // sizes the longest titles are set at.
              top: boxTop,
              width,
              color: "#0b0c0c",
              fontSize: size,
              lineHeight: leading / size,
              // In px, not em, because Satori ignores the em form. It ignores
              // this one too — measured, in both units — so lineCount() rather
              // than this declaration is what the size is solved against. Left
              // in for parity with the page: if Satori ever honours it the lines
              // only get shorter, which cannot overflow the box.
              letterSpacing: -0.015 * size,
            },
            children: heading,
          },
        },
      ],
    },
  };
}

// One element, where it was two. The card was rendered in two passes while
// it had a disc — backdrop, blurred with Sharp, then the type composited over
// it — because Satori has no backdrop-filter and the blur had to reach the
// blob without touching the text. There is nothing to blur now.
function card(parts) {
  return foreground(parts);
}

// Everything a card's contents are derived from, so editing any of it
// re-renders rather than leaving a stale PNG behind. The fit reads the face
// through font-metrics.js, and the date and the number come from
// post-versions.js and date-filters.js.
//
// POSTS_DIR is in the list because its own mtime changes when a post file is
// added or removed, and that renumbers every post after it. Adding a post
// therefore re-renders the whole set, which takes a few seconds and is the
// correct answer rather than a fast wrong one.
//
// One thing it cannot see is a commit. The date and the iteration are
// derived from git history, which can change without any file's mtime
// changing — so a card can go stale locally after a commit. `npm run clean`
// is the fix; CI never hits it, because a fresh checkout has no _site.
const DEPENDENCIES = [
  __filename,
  path.join(__dirname, "font-metrics.js"),
  path.join(__dirname, "post-versions.js"),
  path.join(__dirname, "filters", "date-filters.js"),
  path.join(__dirname, "note-diagram.js"),
  POSTS_DIR,
];

// Skip a render when the PNG is already newer than both the post and this
// script — keeps dev-server rebuilds instant.
function isFresh(outputPath, ...sourcePaths) {
  if (!fs.existsSync(outputPath)) return false;
  const outputTime = fs.statSync(outputPath).mtimeMs;
  return sourcePaths.every(source => fs.statSync(source).mtimeMs < outputTime);
}

// Every week note, in the order Eleventy's collections put them, with the
// number the colophon and the page's gutter print.
//
// That number is an index into the publicWeeknotes collection, and an
// eleventy.after hook cannot see a collection — it is handed the output
// directory and nothing else. So it is derived here the way the collection is
// built: the posts that are not preview drafts, oldest first, numbered from
// one. A draft takes no number and does not push the posts after it along,
// which is what excluding it from the collection does.
//
// Sorted on the date with the filename as the tie-break, which is Eleventy's
// own collection order. The two are not the same thing: a post's front-matter
// date can disagree with the date in its filename, so sorting on the filename
// alone would eventually number the set differently from the site.
function postList() {
  const posts = fs.readdirSync(POSTS_DIR)
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const inputPath = path.join(POSTS_DIR, file);
      const { data } = matter.read(inputPath);
      return {
        inputPath,
        data,
        file,
        // Eleventy takes the front-matter date where there is one and the
        // filename's prefix where there is not.
        date: data.date ? new Date(data.date) : new Date(file.slice(0, 10)),
        // Mirror Eleventy's fileSlug: strip the date prefix and extension.
        slug: file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, ""),
      };
    })
    .sort((a, b) => (a.date - b.date) || a.file.localeCompare(b.file));

  let published = 0;
  for (const post of posts) {
    post.number = post.data.preview ? null : ++published;
  }
  return posts;
}

// The rows of a post's structure, read off the page the build has just
// written. Markdown cannot answer for this — rowsFromHtml counts rendered
// blocks — so the card is derived from the same HTML the reader gets.
//
// The page's directory is the post's filename, date prefix and all, where the
// card's own file is named by the slug with that prefix stripped. The two are
// not interchangeable and using the slug here found nothing, so every card
// rendered without a drawing and nothing said so.
//
// A page that is not there is not fatal — a watcher's first build of a new
// post looks like that — but it is worth a line, because the quiet version of
// this cost a round of rendering all 63 cards to find.
function diagramFor(siteDir, post) {
  if (!siteDir) return null;
  const dir = post.file.replace(/\.md$/, "");
  const page = path.join(siteDir, "posts", "weeknotes", dir, "index.html");
  if (!fs.existsSync(page)) {
    console.warn(`[og-images] no page for ${post.slug}, so its card has no drawing`);
    return null;
  }
  const rows = rowsFromHtml(fs.readFileSync(page, "utf8"));
  const drawing = diagramGeometry(rows, DIAGRAM_CELL, DIAGRAM_GAP, DIAGRAM_H);
  return drawing.length ? drawing : null;
}

async function generateOgImages(outputDir, siteDir) {
  const satori = (await import("satori")).default;
  const sharp = require("sharp");
  const fontData = fs.readFileSync(FONT_PATH);

  fs.mkdirSync(outputDir, { recursive: true });

  async function rasterise(element) {
    const svg = await satori(element, {
      width: WIDTH,
      height: HEIGHT,
      fonts: [{ name: "volksans", data: fontData, weight: 600, style: "normal" }]
    });
    return sharp(Buffer.from(svg)).png().toBuffer();
  }

  async function render(element, outputPath) {
    await sharp(await rasterise(element)).png().toFile(outputPath);
  }

  const jobs = [];
  for (const post of postList()) {
    const outputPath = path.join(outputDir, `${post.slug}.png`);
    if (isFresh(outputPath, post.inputPath, ...DEPENDENCIES)) continue;

    const version = postVersion(post.inputPath);
    // The git-derived publish date, the same value the colophon's Published
    // row and the poster's date print, falling back to the front matter —
    // which is what a preview draft shows, since a draft has no publish
    // commit yet.
    const published = (version && version.published) || post.date;
    jobs.push(render(card({
      title: post.data.title || post.slug,
      diagram: diagramFor(siteDir, post),
      date: dateNumeric(published),
      // The same guard the poster uses: a draft has no place in the sequence,
      // so it shows the date and no number.
      number: post.number && version
        ? `${post.number}.${version.iteration}`
        : null,
    }), outputPath));
  }

  // The homepage card has no post behind it, so it has no date and no number
  // and keeps the whole sheet for the name.
  const homePath = path.join(outputDir, "home.png");
  if (!isFresh(homePath, ...DEPENDENCIES)) {
    jobs.push(render(card({ title: "Ralph Hawkins" }), homePath));
  }

  await Promise.all(jobs);
  return jobs.length;
}

module.exports = { generateOgImages };
