// Build-time Open Graph images (1200x630) for week notes and the homepage.
//
// One card: the top of the post it links to. The page's left gutter, with the
// post date above and the week note number beside the title, and the title
// itself set as large as what is left of the sheet will hold it.
//
// **The date and the number arrived on 2026-12-07**, Ralph's call, after the
// page grew a gutter of figures. The card carried the title alone from
// 2026-08-17 until then; see the furniture section below for what the gutter
// costs the title, which is the whole of the trade.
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
// The same two modules the page's poster reads the date and the number from,
// so a card and the page it links to cannot disagree about either.
const { postVersion } = require("./post-versions.js");
const { dateNumeric } = require("./filters/date-filters.js");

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

// THE GUTTER
// ---------------------------------------------------------------------------
// The card now opens the way the post does: the date on its own line, the
// week note number hanging to the left of the title.
//
// One size for both, on every card — Ralph's call, taken against sizing them
// per card from the title they sit beside. A card is read as a thumbnail, and
// furniture that changed size with the title would make the set look
// inconsistent at the size it is actually seen.
//
// 40px is derived rather than chosen. The page sets its small type at 16
// against a 72px title, a ratio of 0.222; applied to the size this set of
// titles runs at it gives 40, and at 40 the median title comes out 180px, so
// 0.222 x 180 = 40.0. It is a fixed point rather than a number picked by eye.
//
// **What it costs the title**, measured across all 62 titles before it was
// built: the median goes 201px to 181px, which is 10.5%, and the worst case
// 22%. No title gains a line at this size or at any of 32, 48 and 56 — so the
// cost is purely size and never a reflow. Those four sizes cost 8.5%, 10.5%,
// 13.1% and 17.9% at the median; re-measure before moving it.
const FURNITURE = 40;

// The slot the number sits in, and the gap between it and the title column.
// The gap is 0.3125em of the furniture size, which is --heading-number-gap
// against --font-size-small on the page.
//
// **The page measures the slot as the width of "00.00" and this card cannot.**
// The page asks for tabular figures, where every digit is the same width, so
// five characters of "00.00" really is the widest number it can print.
// Volksans' own figures are proportional — "5" is 24.0px at this size against
// "1" at 16.0 — and Satori applies no font-variant-numeric, so here the widest
// five characters are "55.55" at 107.20px, 9.60 wider than "00.00". Measuring
// the slot the page's way left "58.85", the widest number the site can reach,
// clearing the title column by 4.4px — correct, but by luck rather than by
// construction. Four of the widest digit and a full stop is the real ceiling,
// and it holds every number to 99.99 with room to spare.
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
// It carried five blocks placed from the poster's layout table until
// 2026-08-17, then the title alone until 2026-12-07, when the page grew its
// gutter and Ralph asked the card to match it. Three blocks is not a return to
// the five: the standfirst and the separate week-note label are still only on
// the page, and these two sit in the gutter rather than in the measure, so
// what a reader sees at thumbnail size is still the title.
//
// No crop. Nothing is clipped to an em box here: the size is solved so the
// words fit, rather than fitted to a target and then cut.
function foreground({ title, date, number }) {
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
  // **It is pinned there rather than hung a fixed gap above the title**, which
  // was how this was first built and is the page's literal relationship. The
  // title is anchored to the bottom margin, so hanging the date off it sank
  // the pair down the card together whenever the title did not fill its box —
  // on 19 of the 63 cards, and as far as 312px down on "Provocagram", which
  // left a large empty band over a date floating in the middle of the card.
  // Ralph's call, 2026-12-07, taken on the two renders side by side. A card is
  // read as a thumbnail, so the set reading consistently beats any one card
  // repeating the page exactly — and the page's date does not float either: it
  // sits at the top of the content, under the rule.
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
        // The sheet. It came from backdrop() until 2026-12-07, which was
        // rendered and blurred in a pass of its own under this one; with the
        // disc gone there is one element and it paints its own background.
        backgroundColor: SHEET_COLOR,
        fontFamily: "volksans",
      },
      children: [
        // The date, then the number, then the title — tree order, which is
        // paint order in Satori as it is in a browser. Nothing overlaps, so
        // the order is for reading the code rather than for the picture.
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
// **One thing it cannot see is a commit.** The date and the iteration are
// derived from git history, which can change without any file's mtime
// changing — so a card can go stale locally after a commit. `npm run clean`
// is the fix; CI never hits it, because a fresh checkout has no _site.
const DEPENDENCIES = [
  __filename,
  path.join(__dirname, "font-metrics.js"),
  path.join(__dirname, "post-versions.js"),
  path.join(__dirname, "filters", "date-filters.js"),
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
// **Sorted on the date, with the filename as the tie-break**, because that is
// Eleventy's own collection order and because the two are not the same thing:
// 2025-03-08-everyone-wants-a-map carries `date: 2025-03-09`, so filename
// order and date order agree across this set by luck rather than by rule.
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
