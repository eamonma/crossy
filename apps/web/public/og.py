#!/usr/bin/env python3
"""Generator for the type of the Crossy social preview (Open Graph) image, 1200x630.

The card is Crosstopher in 3D, the share card render
(docs/design/logo/app-icon/crosstopher/share-card.png: him and the gold cursor on the
left, the page clean on the right), with the type set on that page: the "Crossy"
wordmark over the landing page's line, "Bring a crossword and a few friends." (copy/arrival.yaml,
arrival.welcome.headline; site.image.alt in copy/site.yaml quotes it).

This script writes og.svg, the type layer alone as a matte: black type on white, the
tagline's lighter tone carried as opacity. qlmanage renders on opaque white, so
og.render.sh reads the matte's darkness as coverage and lays ink (#1D1B18) at that
coverage over the render to make og.png. The wordmark is the canonical
one, Harfang Pro outlines from docs/design/logo/wordmark_data.py (never re-set in live
text on a brand surface); the tagline is set in Georgia, which the rasterizer resolves
without a font fetch.

The SVG canvas is a 1200x1200 SQUARE: the 1200x630 design lives in the top band, the
rest is empty. This is deliberate. macOS `qlmanage` (the only rasterizer here) renders
a non-square viewBox with the wrong vertical scale, but a square one renders 1:1, so
the render script crops the top 1200x630 back out.

Pure stdlib.
"""

import os
import sys

sys.dont_write_bytecode = True  # keep __pycache__ out of the docs tree

HERE = os.path.dirname(os.path.abspath(__file__))
LOGO = os.path.normpath(os.path.join(HERE, "..", "..", "..", "docs", "design", "logo"))
sys.path.insert(0, LOGO)
import wordmark_data as wd  # noqa: E402

W, H = 1200, 630
CANVAS = 1200  # square SVG canvas; the design occupies the top W x H band.

MATTE = "#000"  # og.render.sh paints the type ink #1D1B18 through this matte

# The type block, on the render's clean page (x from about 740 to 1200). Left-aligned
# at TX; the wordmark's baseline sits at his eye line, the tagline in two lines below.
TX = 792
WORD_SIZE = 104             # wordmark size in px: 306 wide, cap height 72
WORD_BASELINE = 300
TRACKING = -0.00625         # em, the lockup's tracking
TAG_SIZE = 30
TAG_LEAD = 40               # tagline line pitch
TAG_GAP = 58                # wordmark baseline to the tagline's first baseline
TAGLINE = ("Bring a crossword", "and a few friends.")


def fmt(v):
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return s if s else "0"


def wordmark(x, baseline, size):
    """The Harfang outlines at `size`, pen starting at x, as SVG paths."""
    k = size / wd.UPEM
    out = [f'  <g fill="{MATTE}">']
    pen = x
    for i, (_ch, adv, kern, _bounds, d) in enumerate(wd.GLYPHS):
        out.append(f'    <path transform="translate({fmt(pen)} {fmt(baseline)}) '
                   f'scale({fmt(k)} -{fmt(k)})" d="{d}"/>')
        pen += adv * k
        if i < len(wd.GLYPHS) - 1:
            pen += kern * k + TRACKING * size
    out.append("  </g>")
    return out, pen - x


def build_svg():
    assert " ".join(TAGLINE) == "Bring a crossword and a few friends."
    word, advance = wordmark(TX, WORD_BASELINE, WORD_SIZE)
    assert TX + advance < W - 60, "wordmark runs into the right margin"
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS}" '
         f'height="{CANVAS}" viewBox="0 0 {CANVAS} {CANVAS}">',
         f'  <!-- Crossy social preview, the type matte: the wordmark (Harfang Pro '
         f'outlines) over the tagline, black on white. {W}x{H} design in the top '
         f'band of a {CANVAS}x{CANVAS} square canvas (qlmanage renders squares 1:1). '
         f'og.render.sh lays it over the share card render. Regenerate: '
         f'python3 og.py && ./og.render.sh -->']
    p.append(f'  <rect width="{CANVAS}" height="{CANVAS}" fill="#FFF"/>')
    p += word
    serif = "Georgia, 'Times New Roman', serif"
    for i, line in enumerate(TAGLINE):
        y = WORD_BASELINE + TAG_GAP + i * TAG_LEAD
        p.append(f'  <text x="{TX + 2}" y="{y}" font-family="{serif}" '
                 f'font-size="{TAG_SIZE}" fill="{MATTE}" fill-opacity="0.72">{line}</text>')
    p.append("</svg>")
    return "\n".join(p) + "\n"


def main():
    with open(os.path.join(HERE, "og.svg"), "w") as fh:
        fh.write(build_svg())
    print(f"wrote og.svg  (type layer, {W}x{H} band)")


if __name__ == "__main__":
    main()
