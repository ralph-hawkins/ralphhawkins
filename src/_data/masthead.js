// The name in the site header.
//
// **One string and nothing else now.** This file used to solve the masthead's
// type as well: two candidate fits from title-fit.js — "Ralph Hawkins" on a
// line, and "Ralph" over "Hawkins", obtained by fitting the longest word — and
// poster-grid.js derived the breakpoint between them from the same numbers.
// The masthead itself went on 2026-12-07: every page carries the body-sized
// running head, so there is no display-type name left to fit, and title-fit.js
// and poster-grid.js have both gone.
//
// It stays a data file rather than a literal in base.njk because the name is
// still a fact about the site rather than a word in a template, and because
// front matter already uses other keys here; `hero` was deliberately not used
// as the key for it, since front matter used `hero: false` to drop the header
// on the notes list and a global under the same name would have collided.
module.exports = {
  name: "Ralph Hawkins",
};
