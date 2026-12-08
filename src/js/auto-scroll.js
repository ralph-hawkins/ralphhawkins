// Open a page at the foot of the running head, so arriving starts at what the
// page is about rather than at the name and intro above it.
//
// main's top edge is the running head's bottom edge: header is the sibling
// directly above with nothing between, and main has no top padding, so main's
// border edge is where the rule under the head is drawn.
//
// Comments here are kept short because JS comments ship to the reader. Fuller
// notes are in CLAUDE.md.

// Scroll to a position over time rather than jumping, so the reader sees
// where the page went. Hand-rolled rather than behavior: 'smooth', which
// picks its own duration from the distance and cannot be told otherwise.
function glideTo(target) {
  const start = window.scrollY;
  const distance = target - start;
  if (!distance) return;

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --duration-scroll is read off :root so the value stays a token.
  const declared = getComputedStyle(document.documentElement)
    .getPropertyValue('--duration-scroll').trim();
  const duration = /^[\d.]+s$/.test(declared)
    ? parseFloat(declared) * 1000
    : parseFloat(declared);

  if (still || !(duration > 0)) {
    window.scrollTo({ top: target, behavior: 'instant' });
    return;
  }

  // Stop the moment the reader does anything: they have said where they want
  // to be, and a page still moving after that is worse than one that never
  // moved.
  let cancelled = false;
  const stop = () => { cancelled = true; };
  const nudges = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  nudges.forEach((n) => window.addEventListener(n, stop, { passive: true }));
  const release = () => nudges.forEach((n) => window.removeEventListener(n, stop));

  const begun = performance.now();
  function step(now) {
    if (cancelled) return release();
    const progress = Math.min(1, (now - begun) / duration);
    // Cubic ease-out: leaves at once and settles slowly.
    const eased = 1 - Math.pow(1 - progress, 3);
    // 'instant' so a future scroll-behavior: smooth in the CSS cannot hand
    // each frame back to the browser and fight this loop.
    window.scrollTo({ top: start + distance * eased, behavior: 'instant' });
    if (progress < 1) requestAnimationFrame(step); else release();
  }
  requestAnimationFrame(step);
}

document.addEventListener('DOMContentLoaded', function () {
  const urlParams = new URLSearchParams(window.location.search);
  const cameFromHomePage = urlParams.get('from') === 'home';

  // Only a fresh arrival: a link followed or an address typed. On a reload or
  // a Back the reader already has a position and the browser is about to
  // restore it, so scrolling would both be wrong and fight the restore.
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
      glideTo(Math.max(0, mainTop));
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
