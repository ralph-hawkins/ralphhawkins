// Open a page at the foot of the running head, so arriving on one starts at
// what the page is about rather than at the name and intro you have just come
// through.
//
// On every page since 2026-12-08: a week note, the notes list, the gallery and
// the 404. They are all the same shape — running head, rule, then the title —
// so they all arrive the same way. It was week notes only before that, which
// made the listing pages the one place the furniture behaved differently.
//
// main's top edge is the running head's bottom edge: the header is a sibling
// directly above it with nothing between, and main carries no top padding, so
// main's border edge is where the rule under the head is drawn. Scrolling to
// it puts that rule on the top of the viewport.
//
// The head is much shorter than the masthead this used to skip — one line of
// the name and two of intro, rather than nine tenths of the screen — so what
// is scrolled past is a few hundred pixels and not a whole viewport.
document.addEventListener('DOMContentLoaded', function () {
  const urlParams = new URLSearchParams(window.location.search);
  const cameFromHomePage = urlParams.get('from') === 'home';

  // Only a *fresh* arrival — a link followed, an address typed. On a reload or
  // a Back the reader already has a position on this page and the browser is
  // about to restore it, so scrolling them to the top of the content is both
  // wrong and a fight.
  //
  // **And it was a fight that showed.** Measured on a reload 1800px into a
  // post: the browser restored 1800 at 7ms, this scrolled to 256 at 11ms, and
  // the browser restored 1800 again at 159ms. Nothing looked broken while the
  // page was just text — but the blob is pinned to the scroll position now, so
  // it was placed on the title, began its fade, and was then thrown 1,544px up
  // the screen at 61% opacity. That is what "the blob moves on page load" was.
  //
  // 'navigate' is the only type that counts. 'reload' and 'back_forward' are
  // the two that restore; 'prerender' is not an arrival at all. A Back served
  // from the bfcache never fires DOMContentLoaded, so it does not reach here
  // either way.
  const navigation = performance.getEntriesByType('navigation')[0];
  const freshArrival = !navigation || navigation.type === 'navigate';

  // Not when / has redirected here, though — that is the one arrival with no
  // preceding page, so the name and intro are worth seeing.
  if (!cameFromHomePage && freshArrival) {
    const main = document.querySelector('main');
    if (main) {
      const mainTop = main.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: Math.max(0, mainTop), behavior: 'instant' });
    }
  }

  // Take 'from=home' off internal links, so the parameter does not travel
  // from the first post to every post after it.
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
