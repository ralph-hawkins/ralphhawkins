// Build-time Open Graph images (1200x630) for week notes and the homepage.
//
// One card: the post's title, set as large as the sheet will hold it, on the
// site's flat background. Nothing else.
//
// **The disc went on 2026-12-07, with the blob it mirrored.** Until then the
// card recreated the page's three-radial-gradient blob in oklch, hues seeded
// from the slug, under a flat 44% sheet that composed the page's two tints —
// and it was drawn in two passes, because the blur had to reach the blob
// without reaching the type. All 62 cards were re-rendered without it.
//
// What that removal took with it, in case any of it is ever wanted back (it
// is all in the git history): hueFromSlug, blobChroma, oklchToRgb, inGamut,
// blobColor, seeded, discFor, blobBackground, glassTint, backdrop, blurSigma,
// faviconDataUri, postColor, overscrollColor, and src/_11ty/slug-hash.js.
const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");
const { fontMetrics } = require("./font-metrics.js");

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
// The card carries the title and nothing else — no week note, no date, no
// standfirst — set as large as the sheet will hold it. With one item on it the
// layout table has nothing left to place and the per-title fit has no other
// block to be sized against, so both requires went on 2026-08-17.
//
// The sheet is now the margin, and nothing else: 60px inside every edge, so
// 1080 x 510 of a 1200 x 630 card. It used to be five of the site's own
// 211.89px modules across — 1059.47, which is a 70.26px margin either side —
// by four rows of three page lines down.
//
// Both of those came off, and for the same reason: they were the page's terms
// on a sheet that no longer has the page's job.
//
//   - The four rows placed nothing here. Being whole page lines they also
//     floored the height budget to 468px of the 490 that margin allowed, and
//     could not have used the rest at any margin.
//   - The five modules capped 32 of the 57 titles. Those are the ones whose
//     longest word already fills the sheet on its own, so no change to the
//     height could move them, and the module tie was buying less than the type
//     it cost. Measured across the set, widening the sheet with the margin is
//     what takes the median gain off zero.
//
// What the card still shares with the page is the face it is set in and the
// baseline its leading snaps to, which is the tie that was doing the work.
// 60 rather than 70.26 is Ralph's call, taken on the numbers: it is the point
// where every card gains and the margin is still unmistakably a margin.
//
// Satori has no CSS grid, so the title is placed absolutely from these
// numbers.
const PAGE_LINE = 1.43 * 16 * 1.5;         // --font-size-base x --line-height-base
const BASELINE = PAGE_LINE / 8;            // the poster's baseline grid

const CARD_MARGIN = 60;
const SHEET_W = WIDTH - 2 * CARD_MARGIN;
const SHEET_X = CARD_MARGIN;
const SAFE_H = HEIGHT - 2 * CARD_MARGIN;
const INK_BOTTOM = HEIGHT - CARD_MARGIN;

// Where Satori puts the bottom of a line box relative to that line's own
// baseline, in em. With advance widths, kerning and every glyph's ink box now
// read out of the font, this is the one term in the model that the font does
// not answer for — it is the shaper's, not the face's — so it was solved off
// the 57 finished cards instead of assumed: 0.1545, spread 0.019 across the
// set, which is the half-pixel the ink measurement can resolve. It is what
// turns a baseline the fit has chosen into the `top` Satori wants.
const BOX_BELOW_BASELINE = 0.1545;

// Leadings are rounded to the baseline exactly as poster.css rounds them, so
// the card's type sits on the same rhythm.
const snap = (v) => Math.round(v / BASELINE) * BASELINE;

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
function linesAt(text, fontSize) {
  const greedy = lineCount(text, fontSize, SHEET_W);
  const width = greedy > 1 ? balancedWidth(text, fontSize, SHEET_W) : SHEET_W;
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
function fillSheet(text) {
  const oneLine = metrics.inkExtents(text);
  const ceiling = Math.floor(Math.min(
    sizeByWidth(text, SHEET_W),               // no single piece may overrun
    SAFE_H / (oneLine.above + oneLine.below)  // nor may one line of it
  ));
  for (let size = ceiling; size > 12; size--) {
    const leading = snap(TITLE_LINE_HEIGHT * size);
    const { lines, width } = linesAt(text, size);
    if (inkHeight(lines, leading, size) <= SAFE_H) return { size, lines, leading, width };
  }
  const size = 12;
  const leading = snap(TITLE_LINE_HEIGHT * size);
  return { size, leading, ...linesAt(text, size) };
}

// The card's sheet: the site background, flat.
//
// It was this colour under two tints — the page's 20% sheet and the post
// panel's 30% over it, which leave 56% of the disc, so the card drew one
// flat 44% sheet and reached the same place in a single layer. With no disc
// behind them a tint of the background over the background is the
// background, so all three went and the colour is what is left.
const SHEET_COLOR = "#EBEDF0";

// The card's type: the title, alone, as large as the sheet will hold it.
//
// It carried the week note, the published date and the standfirst until
// 2026-08-17, placed from the poster's layout table. Ralph asked for the title
// on its own and set bigger, which is what a card is read as at the size one
// is actually seen — a thumbnail in a timeline, where five separate blocks of
// type were four more than survived the scaling down. The facts are all still
// on the page the card links to, in the poster and again in the colophon.
//
// The sheet is the same one, and so is the face and the baseline the leading
// snaps to. What went is the arrangement.
//
// No crop. Nothing is clipped to an em box here: the size is solved so the
// words fit, rather than fitted to a target and then cut.
function foreground({ title }) {
  const heading = drawable(title);
  // The lines come back balanced. Satori has no text-wrap: balance, and greedy
  // wrapping fills each line to the brim and leaves the remainder on the last
  // one — at this size a single orphaned word is the whole bottom third of the
  // card. Narrowing the box cannot change the count, only where the breaks
  // fall, which is why the fit can balance before it measures.
  const { size, lines, leading, width } = fillSheet(heading);

  // The last line's baseline, put where its own deepest glyph lands on the
  // bottom margin, and then the box Satori wants around it.
  const lastBaseline = INK_BOTTOM - metrics.inkExtents(lines[lines.length - 1]).below * size;
  const boxTop = lastBaseline + BOX_BELOW_BASELINE * size - lines.length * leading;

  return {
    type: "div",
    props: {
      style: {
        width: WIDTH,
        height: HEIGHT,
        display: "flex",
        position: "relative",
        // The sheet. It came from backdrop() until 2026-12-07, which was
        // rendered and blurred in a pass of its own under this one; with the
        // disc gone there is one element and it paints its own background.
        backgroundColor: SHEET_COLOR,
        fontFamily: "volksans",
      },
      children: [{
        type: "div",
        props: {
          style: {
            position: "absolute",
            left: SHEET_X,
            // Bottom-anchored, as the title is on the page — the poster
            // anchors it to the end of its rows, and with the rest of the
            // sheet empty its rows are the whole of it. Never centred: that
            // is the one alignment that cannot keep a baseline on the grid.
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
      }],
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

// Skip a render when the PNG is already newer than both the post and this
// script — keeps dev-server rebuilds instant.
function isFresh(outputPath, ...sourcePaths) {
  if (!fs.existsSync(outputPath)) return false;
  const outputTime = fs.statSync(outputPath).mtimeMs;
  return sourcePaths.every(source => fs.statSync(source).mtimeMs < outputTime);
}

async function generateOgImages(outputDir) {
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
  for (const file of fs.readdirSync(POSTS_DIR)) {
    if (!file.endsWith(".md")) continue;
    const inputPath = path.join(POSTS_DIR, file);
    // Mirror Eleventy's fileSlug: strip the date prefix and extension.
    const slug = file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "");
    const outputPath = path.join(outputDir, `${slug}.png`);
    if (isFresh(outputPath, inputPath, __filename)) continue;

    const { data } = matter.read(inputPath);
    jobs.push(render(card({ title: data.title || slug }), outputPath));
  }

  const homePath = path.join(outputDir, "home.png");
  if (!isFresh(homePath, __filename)) {
    jobs.push(render(card({ title: "Ralph Hawkins" }), homePath));
  }

  await Promise.all(jobs);
  return jobs.length;
}

module.exports = { generateOgImages };
