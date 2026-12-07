/* WRAPPING A POST'S SECTIONS
   ------------------------------------------------------------------------
   A markdown-it core rule that groups each `##` with everything under it in
   a <section>, and each `###` inside that in a nested one.

   **It exists for one reason: so a heading's number can be sticky.** A
   sticky element stays put only while its containing block is on screen, and
   until this ran the number was generated content on the heading itself — so
   its containing block was the heading's own box. Measured on nexialist: the
   number held for 84px of scrolling, the height of the heading, and then
   left with it, while the next heading was 812px further down. Markdown is a
   flat list of blocks — heading, paragraph, paragraph, heading — and nothing
   in it says which paragraphs belong to which heading, so there was nothing
   for the number to stick inside. This builds that.

   It is a core rule rather than a transform over the finished HTML because
   markdown-it hands us the document as a list of tokens: inserting a pair of
   tokens is a structural edit, where the same change over a string of HTML
   means matching tags with a regex and hoping no <section> appears in a code
   block.

   **The footnote block closes every open section.** markdown-it-footnote
   appends it at the end of the document, after this rule would otherwise
   have swallowed it into the last section — and the footnotes are apparatus
   about the whole post, not a part of its last section.

   An h3 before any h2 opens a sub-section with no section around it. That is
   left alone rather than guarded: it is legal Markdown, nothing breaks, and
   the number it takes (section zero) is the same one it took before. */
module.exports = function wrapSections(md) {
  md.core.ruler.push("week_note_sections", (state) => {
    const Token = state.Token;
    const out = [];
    // The levels open right now: empty, [2], or [2, 3].
    const open = [];

    // Close every section at or below `level`, innermost first.
    const closeDownTo = (level) => {
      while (open.length && open[open.length - 1] >= level) {
        const close = new Token("section_close", "section", -1);
        close.block = true;
        out.push(close);
        open.pop();
      }
    };

    for (const token of state.tokens) {
      if (token.type === "heading_open" && (token.tag === "h2" || token.tag === "h3")) {
        const level = token.tag === "h2" ? 2 : 3;
        closeDownTo(level);
        const openTag = new Token("section_open", "section", 1);
        openTag.block = true;
        openTag.attrSet("class", level === 2 ? "note-section" : "note-subsection");
        out.push(openTag);
        open.push(level);
      } else if (token.type === "footnote_block_open") {
        closeDownTo(2);
      }
      out.push(token);
    }

    closeDownTo(2);
    state.tokens = out;
  });
};
