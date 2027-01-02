// Open a page at the foot of the running head, so arriving starts at what the
// page is about rather than at the name and intro above it.
//
// main's top edge is the running head's bottom edge: header is the sibling
// directly above with nothing between, and main has no top padding, so main's
// border edge is where the rule under the head is drawn.
//
// The position is set, not animated. Animating it was unreliable two ways:
// following an internal link the cross-document view transition covers the
// page while it moves, so only the end of it is seen; and the frame clock
// started before the first frame arrived, so a late frame jumped most of the
// way in one step. DOMContentLoaded runs before the first paint, so setting
// the position here is not seen happening.
//
// Comments here are kept short because JS comments ship to the reader. Fuller
// notes are in CLAUDE.md.

document.addEventListener('DOMContentLoaded', function () {
  const urlParams = new URLSearchParams(window.location.search);
  const cameFromHomePage = urlParams.get('from') === 'home';

  // Only a fresh arrival: a link followed or an address typed. On a reload or
  // a Back the reader already has a position and the browser is about to
  // restore it, so moving would both be wrong and fight the restore.
  // 'prerender' is not an arrival; a Back from the bfcache never fires
  // DOMContentLoaded, so it does not reach here either way.
  const navigation = performance.getEntriesByType('navigation')[0];
  const freshArrival = !navigation || navigation.type === 'navigate';

  // Not when / has redirected here: that is the one arrival with no preceding
  // page, so the name and intro are worth seeing. See src/index.njk.
  if (!cameFromHomePage && freshArrival) {
    const main = document.querySelector('main');
    if (main) {
      const mainTop = main.getBoundingClientRect().top + window.scrollY;
      // 'instant' so a scroll-behavior: smooth in the CSS cannot turn this
      // back into an animation.
      window.scrollTo({ top: Math.max(0, mainTop), behavior: 'instant' });
    }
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
});
