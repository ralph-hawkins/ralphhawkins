/* The tab icon: the site's R on the page's own colour.

   It is an inline SVG rather than a file because the colour is the page's —
   a week note's own date, and the latest note's everywhere else — so a file
   would mean one icon per post and a request to fetch it. Inline it costs
   about 330 bytes of HTML that is already being fetched.

   THE PATH is Volksans SemiBold's own R, so the tab matches the name in the
   running head. It was read out of src/fonts/volksans/volksans-SemiBold.woff
   with fontTools' SVGPathPen at 1000 units per em; the glyph's bounds are
   x 70 to 610 and y 0 to 700. To take it again, draw the glyph for "R" with
   that pen and replace PATH. Nothing else in the build reads the face for
   this, so the constant is the whole of it.

   THE TRANSFORM sets the cap height at 22 of the 32px tile and centres the
   letter: 22 / 700 = 0.03143, which leaves the R spanning 7.51 to 24.49 with
   a baseline at y 27. The y scale is negative because font coordinates go up
   and SVG's go down.

   THE INK is --color-text from src/css/variables.css, written out again here
   because a data URI cannot read a custom property. If that token moves, this
   moves with it. */
const PATH =
  "M190,0H70V700H400Q486,700,548,642Q610,584,610,490Q610,332,440,290V280" +
  "L610,10V0H480L310,280H190ZM190,590V390H390Q490,390,490,490Q490,590,390,590Z";
const INK = "0b0c0c";

/* Commas rather than spaces between the numbers inside the SVG, because a
   comma is legal in a URI and a space is not: a comma costs one byte where
   %20 costs three. The spaces that are left are the ones between attributes.

   The quotes are percent-encoded rather than written out, and that is not
   tidying. Nunjucks escapes its output, so a quote reaching the template
   becomes &#39; — five bytes where %27 is three, on every page.

   It takes the hex and not the date, so it is the same value the page's own
   --color-tint-fallback carries and the two cannot disagree. A bad one throws
   rather than shipping: an icon with no colour is invisible in a tab, and
   nothing else in the build would notice. */
function dataUri(hex) {
  const sheet = String(hex).trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(sheet)) {
    throw new Error(`favicon: expected a six-digit hex colour, got ${hex}`);
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<rect width="32" height="32" fill="#${sheet}"/>` +
    `<path fill="#${INK}" transform="translate(5.3143,27) scale(.03143,-.03143)" d="${PATH}"/>` +
    `</svg>`;
  return "data:image/svg+xml," + svg
    .replace(/#/g, "%23")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .replace(/"/g, "%27")
    .replace(/ /g, "%20");
}

module.exports = { dataUri };
