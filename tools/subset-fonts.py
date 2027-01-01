"""Subset a Volksans face to the characters the site can set.

A full face is about 40 kB and holds 1,099 glyphs. The site can only ever set
the 192 characters in CHARS below, so the rest is weight every reader pays
for and nobody sees. Subsetting takes each face to about 12.6 kB.

Run from the repo root, one face at a time:

    python3 tools/subset-fonts.py src/fonts/volksans/volksans-Normal.woff2 \\
        src/fonts/volksans

    python3 tools/subset-fonts.py src/fonts/volksans/volksans-SemiBold.woff2 \\
        src/fonts/volksans --woff

The source and the output directory can be the same place: the file is read
into memory before anything is written.

To rewrite the coverage manifest without touching a font:

    python3 tools/subset-fonts.py --manifest src/fonts/volksans

--woff also writes a .woff beside the .woff2. Only SemiBold and Light need
one, because src/_11ty/font-metrics.js parses WOFF rather than WOFF2 and the
Open Graph card measures those two faces. Nothing measures Normal.

It is not part of the build and nothing in npm calls it. fontTools is
installed on this machine and is deliberately not a project dependency: this
runs by hand on the rare day the face or the character set changes, and the
files it writes are committed.

## Where a full face comes from

Once a face has been subset, the committed file IS the subset and the other
1,000 glyphs are gone from the working tree. To widen the character set you
need the full face back:

    git show 3dbb504:src/fonts/volksans/volksans-Normal.woff2 > /tmp/full.woff2

3dbb504 is the last commit before the faces were subset. The script refuses
to run on a file that has already been subset, so a second run by mistake
cannot quietly narrow the set further.

## Why not the OTF

~/Library/Fonts holds volksans-Regular.otf and volksans-SemiBold.otf, and
both are the same cut as the served files: same version string, same 1,099
glyphs, identical advance widths. They are still the wrong source. Their
outlines are CFF cubics, and converting those to the quadratics a .woff2
wants does not reproduce the files the site serves -- measured, 1,069 of
1,099 glyphs differ on Normal and 614 on SemiBold, so whoever built the
served faces used a different conversion. Subsetting the served .woff2
drops glyphs and changes no curve at all.

The Light face is the exception and was made from the OTF, because the repo
had no Light .woff2 to subset. to_truetype() below is the path it took and is
kept for any CFF source.

## The Light face is one character short

volksans-Light.woff2 was built before CHARS gained U+21A9, the footnote
back-link, so it covers 191 characters where these two cover 192. It is
harmless: a title cannot contain a footnote marker. The file is left as it
is rather than rebuilt for one glyph no title can use. If Light is ever
rebuilt it will pick the character up and the three faces will match.

## Two runs are not byte-identical

A font carries the time it was built, and brotli compresses a different
timestamp to a different length, so the size moves by a few dozen bytes
between runs with no other change. To check a rebuild really matches what is
committed, zero head.modified and head.created on both and compare the sfnt,
not the woff2.
"""

import json
import os
import sys

from fontTools.ttLib import TTFont, newTable
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Subsetter, Options

# Accented Latin. It costs about 2.7 kB a face and the trade was settled by a
# title that needed it: "Limbic Opik" is spelt with an O-diaeresis, and a
# letter the face does not hold is set in Arial at 128px.
ACCENTS = ("".join(chr(c) for c in range(0x00C0, 0x0100))
           + "\u0152\u0153\u0178\u015e\u015f\u0160\u0161\u017d\u017e")

# Deliberately wider than the words on the site today. A subset fitted to
# what exists drops to Arial the first time a new post uses anything else,
# and at body size that is far harder to spot than it was at poster size.
CHARS = (
    # Every printable ASCII character.
    "".join(chr(c) for c in range(0x20, 0x7F))
    # The punctuation the writing uses.
    + "\u2018\u2019\u201c\u201d"      # curly quotes
    + "\u2013\u2014\u2010\u2011"      # en, em, hyphen, non-breaking hyphen
    + "\u2026\u00b7\u2022"            # ellipsis, middle dot, bullet
    + "\u00a0\u00ad"                  # non-breaking space, soft hyphen
    + "\u00a3\u20ac\u00a9\u00ae"      # pound, euro, copyright, registered
    + "\u00b0\u00d7\u00f7\u00b1"      # degree, times, divide, plus-minus
    + "\u2192\u2190\u2191\u2193"      # arrows, as the post nav uses
    + "\u21a9"                        # the footnote back-link
    + ACCENTS
)

# Volksans does not hold these, so no subset can. U+2011 maps to a blank
# glyph and U+00AD is a soft hyphen the shaper handles. Listed so the
# coverage report below does not cry wolf about them.
NOT_IN_FACE = "\u2011"

# fontTools keeps a default set of layout features that is nearly right --
# kerning and the standard ligatures stay, and the rest of a 40 kB GPOS goes.
# It does not keep tnum, and the site asks for tabular figures in eight
# places: the notes list days, the gallery numbers, the colophon, the page
# label and the gutter figures. Without it every one of those number columns
# stops lining up. It costs about 300 bytes a face.
KEEP_FEATURES = ["tnum"]

# A full face. Anything much smaller has already been subset.
FULL_FACE_GLYPHS = 1000

# Where the coverage manifest goes. The build reads it to check that no page
# uses a character the faces cannot set, and it has to be generated rather
# than written by hand: a list of codepoints kept in step with the fonts by
# hand is a list that goes stale. It is read from every face on disk after a
# run, so it always describes the files as they are.
#
# Not in src/fonts/, because that directory is copied to _site and no reader
# needs this.
MANIFEST = "src/_11ty/font-coverage.json"


def to_truetype(font, max_err=1.0):
    """Swap CFF outlines for glyf ones, converting the curves.

    Only a CFF source needs this. A .woff2 the site already serves has glyf
    outlines and must not go through here -- see the docstring.
    """
    assert font.sfntVersion == "OTTO" and "CFF " in font
    glyph_set = font.getGlyphSet()
    pen_glyphs = {}
    for name in font.getGlyphOrder():
        pen = TTGlyphPen(glyph_set)
        # Cubic to quadratic, to the error the TrueType format wants.
        glyph_set[name].draw(Cu2QuPen(pen, max_err, reverse_direction=True))
        pen_glyphs[name] = pen.glyph()

    font["loca"] = newTable("loca")
    glyf = font["glyf"] = newTable("glyf")
    glyf.glyphOrder = font.getGlyphOrder()
    glyf.glyphs = pen_glyphs
    del font["CFF "]
    for dead in ("VORG", "CFF2"):
        if dead in font:
            del font[dead]

    # maxp goes from version 0.5 (all a CFF font needs) to 1.0, which has a
    # dozen more fields describing the hinting a TrueType rasteriser may meet.
    # There is no hinting here, so they are all zero but maxZones.
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    maxp.numGlyphs = len(pen_glyphs)
    # Compiling glyf is what works out each glyph's bounds, and maxp.recalc
    # below reads them. Setting the fields first and compiling after fails on
    # the first glyph, because it has no xMin yet.
    glyf.compile(font)
    maxp.maxZones = 1
    maxp.maxTwilightPoints = 0
    maxp.maxStorage = 0
    maxp.maxFunctionDefs = 0
    maxp.maxInstructionDefs = 0
    maxp.maxStackElements = 0
    maxp.maxSizeOfInstructions = 0
    maxp.maxComponentElements = max(
        (len(g.components) if g.isComposite() else 0) for g in pen_glyphs.values())
    maxp.recalc(font)

    font["head"].glyphDataFormat = 0
    font["head"].indexToLocFormat = 1
    font.sfntVersion = "\000\001\000\000"
    return font


def subset(font, chars):
    options = Options()
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ["DSIG"]
    options.layout_features += KEEP_FEATURES
    s = Subsetter(options=options)
    s.populate(text=chars)
    s.subset(font)
    return font


def features(font):
    """Every layout feature the font still carries."""
    got = set()
    for tag in ("GSUB", "GPOS"):
        if tag in font:
            for rec in font[tag].table.FeatureList.FeatureRecord:
                got.add(rec.FeatureTag)
    return got


def check(font, source_metrics):
    """Fail loudly rather than ship a face that has quietly lost something."""
    # Every feature the site depends on.
    got = features(font)
    for tag in KEEP_FEATURES:
        assert tag in got, f"{tag} was dropped -- number columns would not line up"
    assert "kern" in got, "kerning was dropped"

    # Every character the face can set is still there.
    cmap = font.getBestCmap()
    missing = [c for c in sorted(set(CHARS) - set(NOT_IN_FACE))
               if ord(c) not in cmap]
    assert not missing, ("dropped characters the face holds: "
                         + ", ".join(f"U+{ord(c):04X}" for c in missing))

    # The vertical metrics are what fonts.css matches Arial to. If these move
    # the fallback stops occupying the same space and the page reflows on swap.
    now = read_metrics(font)
    assert now == source_metrics, (
        f"vertical metrics changed: {source_metrics} -> {now}")


def read_metrics(font):
    hhea, os2, head = font["hhea"], font["OS/2"], font["head"]
    return (head.unitsPerEm, hhea.ascent, hhea.descent, hhea.lineGap,
            os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap,
            os2.usWinAscent, os2.usWinDescent, os2.usWeightClass)


def write_manifest(out_dir):
    """Record what the faces on disk can set, for the build to check against.

    The union across the three faces, not each face's own set. The build
    cannot tell which weight sets a given character without a CSS engine, so
    it checks the union and accepts that a character held by two faces but
    not the third would pass. The three differ by one character today -- see
    the Light note in the docstring -- so that gap is one glyph wide.
    """
    faces = {}
    union = set()
    for name in ("Normal", "SemiBold", "Light"):
        path = f"{out_dir}/volksans-{name}.woff2"
        if not os.path.exists(path):
            continue
        cmap = set(TTFont(path).getBestCmap())
        faces[name] = len(cmap)
        union |= cmap

    manifest = {
        "note": ("Generated by tools/subset-fonts.py. Do not edit. The union of "
                 "the codepoints the subset faces can set; src/_11ty/"
                 "font-coverage.js fails the build if a page uses anything "
                 "else."),
        "faces": faces,
        "codepoints": sorted(union),
    }
    with open(MANIFEST, "w") as f:
        json.dump(manifest, f, indent=1)
        f.write("\n")
    return manifest


def main(src, out_dir, also_woff=False):
    name = os.path.basename(src).rsplit(".", 1)[0]
    before = os.path.getsize(src)

    font = TTFont(src)
    glyphs_in = font["maxp"].numGlyphs
    assert glyphs_in >= FULL_FACE_GLYPHS, (
        f"{src} has only {glyphs_in} glyphs, so it has already been subset. "
        "Subsetting it again would narrow the character set. Get the full "
        "face from git history -- see the docstring.")

    source_metrics = read_metrics(font)

    if font.sfntVersion == "OTTO":
        to_truetype(font)

    subset(font, CHARS)
    check(font, source_metrics)

    font.flavor = "woff2"
    font.save(f"{out_dir}/{name}.woff2")
    after = os.path.getsize(f"{out_dir}/{name}.woff2")
    written = [f"{name}.woff2"]

    if also_woff:
        font.flavor = "woff"
        font.save(f"{out_dir}/{name}.woff")
        written.append(f"{name}.woff")

    print(f"{name}")
    print(f"  characters   {len(set(CHARS))} asked for, "
          f"{len(set(CHARS) - set(NOT_IN_FACE))} in the face")
    print(f"  glyphs       {glyphs_in} -> {font['maxp'].numGlyphs}")
    print(f"  features     {' '.join(sorted(features(font)))}")
    print(f"  woff2        {before:,} -> {after:,} bytes "
          f"({before - after:,} saved)")
    print(f"  wrote        {', '.join(written)}")

    manifest = write_manifest(out_dir)
    faces = "  ".join(f"{k} {v}" for k, v in manifest["faces"].items())
    print(f"  coverage     {len(manifest['codepoints'])} codepoints across "
          f"the faces on disk ({faces})")
    print(f"               written to {MANIFEST}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if "--manifest" in sys.argv:
        # Rewrite the manifest from the faces already on disk, touching no
        # font. Needed because the guard above refuses a subset source, so a
        # plain re-run cannot be used to refresh it.
        m = write_manifest(args[0])
        faces = "  ".join(f"{k} {v}" for k, v in m["faces"].items())
        print(f"{MANIFEST}: {len(m['codepoints'])} codepoints ({faces})")
    else:
        main(args[0], args[1], also_woff="--woff" in sys.argv)
