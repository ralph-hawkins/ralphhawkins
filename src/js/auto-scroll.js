// Open a page at the foot of the running head, so arriving starts at what the
// page is about rather than at the name and intro above it.
//
// main's top edge is the running head's bottom edge: header is the sibling
// directly above with nothing between, and main has no top padding, so main's
// border edge is where the rule under the head is drawn.
//
// The position is set, not animated, and it has to be set before the page is
// painted: otherwise the reader sees the running head and then a jump. Three
// things make that certain rather than merely likely.
//
//   - The tag carries blocking="render", so the browser does not paint until
//     this has run. Waiting on DOMContentLoaded to beat the first paint is a
//     race, and it is only reliably won on a fast local machine.
//   - This runs as soon as the file does, not on DOMContentLoaded. A deferred
//     script runs after the document is parsed, so main is already there.
//   - A prerendered page is positioned again when it is shown. A browser that
//     prerenders links builds the page before the reader asks for it.
//
// Comments here are kept short because JS comments ship to the reader. Fuller
// notes are in CLAUDE.md.

function positionAtContent() {
  // Not when / has redirected here: that is the one arrival with no preceding
  // page, so the name and intro are worth seeing. See src/index.njk.
  if (new URLSearchParams(window.location.search).get('from') === 'home') return;

  // Only a fresh arrival: a link followed or an address typed. On a reload or
  // a Back the reader already has a position and the browser is about to
  // restore it, so moving would both be wrong and fight the restore. A Back
  // served from the bfcache does not run this at all.
  const navigation = performance.getEntriesByType('navigation')[0];
  if (navigation && navigation.type !== 'navigate') return;

  const main = document.querySelector('main');
  if (!main) return;

  const mainTop = main.getBoundingClientRect().top + window.scrollY;
  // 'instant' so a scroll-behavior: smooth in the CSS cannot turn this back
  // into an animation.
  window.scrollTo({ top: Math.max(0, mainTop), behavior: 'instant' });
}

positionAtContent();

// A prerendered page is built before the reader asks for it and revealed on
// activation, which can put the scroll back where the document started.
// Setting it again costs nothing when it was already right.
if (document.prerendering) {
  document.addEventListener('prerenderingchange', positionAtContent, { once: true });
}

// Take 'from=home' off internal links so the parameter does not travel from
// the first post to every post after it.
document.addEventListener('click', function (e) {
  const link = e.target.closest('a');
  if (link && link.href) {
    const linkUrl = new URL(link.href);
    if (linkUrl.hostname === window.location.hostname) {
      linkUrl.searchParams.delete('from');
      link.href = linkUrl.toString();
    }
  }
});
