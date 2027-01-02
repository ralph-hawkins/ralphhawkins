const path = require("path");
const dateFilters = require("./src/_11ty/filters/date-filters.js");
const { imageSize } = require("./src/_11ty/filters/image-size.js");
const { bundle } = require("./src/_11ty/css-bundle.js");
const { postVersion, resetCacheIfNewCommits } = require("./src/_11ty/post-versions.js");
const tint = require("./src/_11ty/tint.js");
const favicon = require("./src/_11ty/favicon.js");

module.exports = function(eleventyConfig) {
  // Add date filters
  Object.keys(dateFilters).forEach(filterName => {
    eleventyConfig.addFilter(filterName, dateFilters[filterName]);
  });

  // Reads intrinsic width/height from an image file so templates can reserve
  // layout space and avoid CLS.
  eleventyConfig.addFilter("imageSize", imageSize);

  // Fallback meta description for pages without one in front matter: the
  // post body as plain text, skipping the layout's own header furniture.
  eleventyConfig.addFilter("excerpt", require("./src/_11ty/filters/excerpt.js").excerpt);

  // Words in a post body, for the colophon.
  eleventyConfig.addFilter("wordCount", require("./src/_11ty/filters/excerpt.js").wordCount);

  // Atom feed (src/feed.njk): resolve a post's relative URLs against the site
  // so they still work in a reader, and escape values for XML.
  const feedFilters = require("./src/_11ty/filters/feed.js");
  eleventyConfig.addFilter("absoluteUrls", feedFilters.absoluteUrls);
  eleventyConfig.addFilter("xmlEscape", feedFilters.xmlEscape);
  eleventyConfig.addFilter("latestUpdate", feedFilters.latestUpdate);

  // Version + publish metadata derived from git history: the first commit
  // where a post exists without preview: true is v1.0 and sets the publish
  // timestamp; every later commit touching the file bumps the minor version
  // (unless its subject contains [skip-version]). Needs full history in CI —
  // the deploy workflow checks out with fetch-depth: 0.
  eleventyConfig.addFilter("postVersion", postVersion);

  // The page tint. tintTurn is how far round the hue circle the year has
  // come, which the stylesheet subtracts from --tint-hue-start; tintHex is
  // the same colour as sRGB, for browsers with no oklch(). See
  // src/_11ty/tint.js.
  eleventyConfig.addFilter("tintTurn", tint.turn);
  eleventyConfig.addFilter("tintHex", tint.hex);

  // The tab icon, which takes the same colour. It is built from the hex
  // rather than from the date, so it cannot disagree with the page it is on.
  // See src/_11ty/favicon.js.
  eleventyConfig.addFilter("faviconUri", favicon.dataUri);
  eleventyConfig.on("eleventy.before", resetCacheIfNewCommits);

  // Markdown footnotes ([^1] syntax). The caption override drops the default
  // [n] brackets so the reference is a bare superscript digit — see footnote
  // styles in components.css.
  eleventyConfig.amendLibrary("md", (md) => {
    md.use(require("markdown-it-footnote"));
    // Groups each ## (and each ### inside it) with the blocks that follow it,
    // so a heading's number has something to stay put inside while the reader
    // scrolls the section. See src/_11ty/section-wrap.js for why.
    require("./src/_11ty/section-wrap.js")(md);
    md.renderer.rules.footnote_caption = (tokens, idx) => {
      let n = String(tokens[idx].meta.id + 1);
      if (tokens[idx].meta.subId > 0) n += `:${tokens[idx].meta.subId}`;
      return n;
    };
    md.renderer.rules.footnote_block_open = () =>
      '<hr class="footnotes-sep">\n' +
      '<section class="footnotes">\n' +
      '<h3 class="footnotes-title">Foot notes</h3>\n' +
      '<ol class="footnotes-list">\n';
  });

  // Add collection for public weeknotes only
  // Excludes any weeknotes with preview: true in front matter
  // Use this collection for navigation, footer lists, and homepage redirects
  eleventyConfig.addCollection("publicWeeknotes", function(collectionApi) {
    return collectionApi.getFilteredByTag("weeknotes")
      .filter(post => !post.data.preview);
  });

  // Add collection for weeknotes grouped by year and month
  // Only includes public weeknotes (preview posts are filtered out)
  eleventyConfig.addCollection("weeknotesByDate", function(collectionApi) {
    const posts = collectionApi.getFilteredByTag("weeknotes")
      .filter(post => !post.data.preview) // Exclude preview posts
      .reverse();

    // Group by numeric year and month (0–11) so ordering is plain number
    // sorting; the month's display name is formatted only at the end, never
    // parsed back from a string.
    const grouped = {};
    posts.forEach(post => {
      const year = post.date.getFullYear();
      const month = post.date.getMonth();

      if (!grouped[year]) grouped[year] = {};
      if (!grouped[year][month]) grouped[year][month] = [];

      grouped[year][month].push(post);
    });

    // Convert to array structure to preserve descending order
    // (JS objects iterate integer-like keys in ascending order)
    return Object.keys(grouped)
      .sort((a, b) => b - a) // Sort years descending
      .map(year => ({
        year,
        months: Object.keys(grouped[year])
          .sort((a, b) => b - a) // Sort months descending
          .map(month => ({
            month: new Date(year, month).toLocaleString('en-GB', { month: 'long' }),
            posts: grouped[year][month]
          }))
      }));
  });

  // Add collection for gallery items (newest first)
  eleventyConfig.addCollection("gallery", function(collectionApi) {
    return collectionApi.getFilteredByTag("gallery").sort((a, b) => {
      return b.date - a.date; // Sort by date, newest first
    });
  });

  // Navigation filters for prev/next post links
  eleventyConfig.addFilter("getPrevPost", function(collection, page) {
    const index = collection.findIndex(post => post.url === page.url);
    return index > 0 ? collection[index - 1] : null;
  });

  eleventyConfig.addFilter("getNextPost", function(collection, page) {
    const index = collection.findIndex(post => post.url === page.url);
    return index >= 0 && index < collection.length - 1 ? collection[index + 1] : null;
  });

  // Sequential number of a post within a collection (oldest = 1). Read against
  // publicWeeknotes, so it is the week note's number — the colophon's Version
  // row sets it where a version's major part would go. Preview drafts aren't
  // in that collection and come back null, which is what the row falls back
  // on.
  eleventyConfig.addFilter("getPostNumber", function(collection, page) {
    const index = collection.findIndex(post => post.url === page.url);
    return index >= 0 ? index + 1 : null;
  });

  // Bundle CSS: main.css has its @import chain inlined at build time and is
  // written to /css/main.css as a single file; every other .css file is a
  // partial of that bundle, so it compiles to nothing on its own (returning
  // undefined tells Eleventy to skip it). Registering .css as a template
  // format also makes the dev server watch the partials for changes.
  eleventyConfig.addTemplateFormats("css");
  eleventyConfig.addExtension("css", {
    outputFileExtension: "css",
    compile: function (inputContent, inputPath) {
      if (path.basename(inputPath) !== "main.css") return;
      return () => bundle(inputPath);
    }
  });

  // Generate Open Graph images for week notes and the homepage after each
  // build. Writes to _site/images/og/; head-common.njk points at these when a
  // page has no explicit image in front matter.
  eleventyConfig.on("eleventy.after", async ({ dir }) => {
    const { generateOgImages } = require("./src/_11ty/og-images.js");
    const count = await generateOgImages(path.join(dir.output, "images", "og"));
    if (count > 0) console.log(`[og-images] rendered ${count} image(s)`);
  });

  // Fill in each post colophon's Weight. Passed the input directory as well
  // as the output one because passthrough copy may still be in flight here —
  // see resolveAsset in page-weight.js. Runs after the OG pass, which writes
  // images no page requests, so ordering between the two doesn't matter.
  // Before anything else reports: a page that uses a character the faces
  // cannot set would ship with that character in Arial, and at body size
  // nobody notices. Fails the build rather than warns -- see
  // src/_11ty/font-coverage.js.
  eleventyConfig.on("eleventy.after", ({ dir }) => {
    const { checkCoverage } = require("./src/_11ty/font-coverage.js");
    const { pages, characters, offenders, unknownEntities } = checkCoverage(dir.output);

    const lines = [];
    for (const [ch, { pages: where, sample }] of offenders) {
      const cp = ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
      lines.push(`  ${JSON.stringify(ch)} U+${cp} on ${where.size} page(s), e.g. `
        + `${[...where][0]}\n      ...${sample}...`);
    }
    for (const [name, where] of unknownEntities) {
      lines.push(`  &${name}; is an entity font-coverage.js does not know, on `
        + `${where.size} page(s), e.g. ${[...where][0]}`);
    }

    if (lines.length > 0) {
      const what = [
        offenders.size && `${offenders.size} character(s) the subset faces cannot set`,
        unknownEntities.size && `${unknownEntities.size} unknown entity name(s)`,
      ].filter(Boolean).join(" and ");
      throw new Error(
        `[font-coverage] ${what}:\n${lines.join("\n")}\n\n`
        + `  Each would be drawn in Arial. To allow one, add it to CHARS in `
        + `tools/subset-fonts.py and re-run the script on a full face from `
        + `git history, then rebuild. If the face genuinely cannot hold it, `
        + `add it to ALLOWED in src/_11ty/font-coverage.js with the reason.`);
    }
    console.log(`[font-coverage] ${characters} distinct characters across `
      + `${pages} page(s), all covered`);
  });
  eleventyConfig.on("eleventy.after", ({ dir }) => {
    const { weighPages } = require("./src/_11ty/page-weight.js");
    const weighed = weighPages(dir.output, dir.input);
    if (weighed.length === 0) return;
    const dropped = weighed.filter(page => page.dropped);
    const unsettled = weighed.filter(page => !page.dropped && !page.settled);
    console.log(`[page-weight] measured ${weighed.length - dropped.length} page(s)`);
    for (const page of dropped) {
      console.warn(`[page-weight] no weight for ${page.htmlPath}: missing ${page.missing.join(", ")}`);
    }
    for (const page of unsettled) {
      console.warn(`[page-weight] ${page.htmlPath} did not settle; using ${page.kb} kB`);
    }
  });

  // Add assets
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/fonts");
  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy("src/robots.txt");
  eleventyConfig.addPassthroughCopy("src/CNAME");

  // Add site data
  eleventyConfig.addGlobalData("site", {
    url: "https://ralphhawkins.co.uk",
    // GoatCounter site code — the "x" in x.goatcounter.com. Not cosmetic: a
    // code that does not resolve returns 400 on every page load, where the
    // right one returns a 43-byte 1x1 GIF. Empty emits no beacon at all, which
    // is how this sat in the repo before the account existed.
    // See src/_includes/analytics.njk for why it is a beacon and not count.js.
    goatcounter: "ralphhawkins"
  });

  // Config
  return {
    dir: {
      input: "src",
      output: "_site"
    },
    pathPrefix: "/", // Custom domain uses root path
    templateFormats: ["md", "njk", "html"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk"
  };
};
