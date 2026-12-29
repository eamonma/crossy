#!/usr/bin/env python3
"""The Crossy logo, generated. One geometry definition feeds every artifact:

  asleep/mark-light.svg / mark-dark.svg       the asleep mark: Crosstopher asleep
  asleep/favicon-{16,32}-{light,dark}.svg     its 16 and 32px reductions
  asleep/lockup-light.svg / lockup-dark.svg   asleep mark, gap, wordmark
  apps/web/public/favicon.svg                 the asleep mark, scheme-aware
  mark-light.svg / mark-dark.svg              the grid mark (3x3 core crop)
  wordmark-light.svg / wordmark-dark.svg      Crossy, Harfang Pro outlines
  lockup-horizontal-*.svg / lockup-stacked-*  the grid mark's lockups
  app-icon/icon-light.svg / icon-dark.svg     the grid at crop-medium (wordless, flat)
  exports/{web,ios,android}/                  the brand set per platform (wordmark,
                                              asleep mark, asleep lockups), plus the
                                              app copies listed in APP_COPIES

The asleep mark is the web's mark: the favicon and the header. It is
Crosstopher (the iOS icon, a Blender render) drawn flat and asleep, defined
once as numbers (ASLEEP_GOLD, ASLEEP_BODY, MOON_*). The crossword core is
defined once too (CORE, CORE_BLOCKS, GOLD_CORE); crop-medium crops wide around
it, the grid mark crops tight to it. The wordmark outlines live in wordmark_data.py, written once by
extract_wordmark.py from the project's Adobe Fonts kit. Drift checks assert
the hand-placed copies still carry the asleep mark's geometry: the web mark in
apps/web/src/ui/primitives.tsx, the share card's lockup in
packages/share-card/src/brand.ts, the browser extension's pages and pill, and
the sign-in callback page.

Pure stdlib. Run `python3 generate.py`; run ./render.sh for the preview PNGs.
`python3 generate.py --check` writes nothing and fails if any emitted file is
stale; CI runs it.
The renders are not generated here: the iOS app icon, the Android launcher
layers and the share card are Crosstopher in Blender (app-icon/crosstopher/
render.sh, android.sh, share-card.sh).
"""

import math
import os
import re
import sys

sys.dont_write_bytecode = True  # keep __pycache__ out of the docs tree

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", "..", ".."))

# --check regenerates in memory and compares with what is committed, writing
# nothing: CI runs it, so a hand edit to an emitted file, or a generator
# change committed without its output, fails the build.
CHECK = "--check" in sys.argv[1:]
STALE = []


def emit(path, text):
    """Write one generated file, or under --check, note it if it differs."""
    if CHECK:
        try:
            with open(path) as fh:
                same = fh.read() == text
        except FileNotFoundError:
            same = False
        if not same:
            STALE.append(os.path.relpath(path, REPO))
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as fh:
        fh.write(text)

# ---------------------------------------------------------------- tokens
GROUND_L = "#F2F1EC"  # Studio ground (bone paper)
GROUND_D = "#121118"  # Observatory ground
INK = "#1D1B18"
BONE = "#EDEAE2"
GOLD = "#978365"  # gold-9, the single accent: the Y's cell (the grid marks)
CURSOR_GOLD = "#D9A43A"  # the icon's rendered gold, the cell beside him (the asleep mark)
GLAZE = "#17161A"        # his body: the icon's ink glaze (scene.py ink)
GLAZE_NIGHT = "#0C0B10"  # his body in dark, a shade under the Observatory ground

# ------------------------------------------------- the crossword core (3x3)
# Blocks step down the anti-diagonal; the six open cells spell CROSSY row-major;
# the gold cell is the Y. Every artifact below is a crop or reduction of this.
CORE = {(0, 0): "C", (1, 0): "R", (0, 1): "O", (2, 1): "S", (1, 2): "S", (2, 2): "Y"}
CORE_BLOCKS = {(2, 0), (1, 1), (0, 2)}
GOLD_CORE = (2, 2)


def fmt(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return s if s else "0"


def fmt3(v):
    s = f"{v:.4f}".rstrip("0").rstrip(".")
    return s if s else "0"


# ==========================================================================
# Flat crop-medium, wordless (the iOS icon before the rendered ones). A 5x5 grid around the core; the frame
# slices the outer ring mid-cell so the puzzle reads as continuing past the
# icon. The six open cells still hold the CROSSY skeleton, its letters
# retired; the outer blocks mirror across the main diagonal, so the four
# never read as a pinwheel. iOS applies its own squircle mask, so the
# emitted SVG is a full square.
# ==========================================================================

CANVAS = 1024
ICON_R = 0     # emitted SVG is a full square; iOS applies its own mask


class Icon:
    def __init__(self, dark, comment):
        self.dark = dark
        self.ground = GROUND_D if dark else GROUND_L
        self.parts = [
            f"  <!-- {comment} -->",
            f'  <defs><clipPath id="mask"><rect width="{CANVAS}" height="{CANVAS}" '
            f'rx="{ICON_R}"/></clipPath></defs>',
            f'  <rect width="{CANVAS}" height="{CANVAS}" rx="{ICON_R}" fill="{self.ground}"/>',
            '  <g clip-path="url(#mask)">',
        ]
        self._closed = False

    def rect(self, x, y, w, h, fill):
        self.parts.append(f'  <rect x="{fmt(x)}" y="{fmt(y)}" width="{fmt(w)}" '
                          f'height="{fmt(h)}" fill="{fill}"/>')

    def line(self, x1, y1, x2, y2, w, color):
        self.parts.append(f'  <line x1="{fmt(x1)}" y1="{fmt(y1)}" x2="{fmt(x2)}" '
                          f'y2="{fmt(y2)}" stroke="{color}" stroke-width="{fmt(w)}"/>')

    def svg(self):
        if not self._closed:
            self.parts.append("  </g>")
            self._closed = True
        body = "\n".join(self.parts)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS}" '
                f'height="{CANVAS}" viewBox="0 0 {CANVAS} {CANVAS}">\n{body}\n</svg>\n')


class CropGrid:
    """N x N grid, cell size S, origin (gx, gy) that may be negative so the frame
    slices the outer ring mid-cell. Core placed at cell offset (ox, oy)."""

    def __init__(self, n, s, gx, gy, core_off, extra_blocks):
        self.n, self.s, self.gx, self.gy = n, s, gx, gy
        cx, cy = core_off
        self.letters = {(cx + c, cy + r): ch for (c, r), ch in CORE.items()}
        self.blocks = {(cx + c, cy + r) for (c, r) in CORE_BLOCKS} | set(extra_blocks)
        self.gold = (cx + GOLD_CORE[0], cy + GOLD_CORE[1])

    def cell_xy(self, c, r):
        return self.gx + c * self.s, self.gy + r * self.s

    def validate(self):
        assert not (set(self.letters) & self.blocks), "letter on a block"
        read = "".join(self.letters[cr]
                       for cr in sorted(self.letters, key=lambda p: (p[1], p[0])))
        assert read == "CROSSY", f"reads {read}"
        assert self.gold in self.letters and self.letters[self.gold] == "Y"
        n = self.n
        sym = all((n - 1 - c, n - 1 - r) in self.blocks for (c, r) in self.blocks)
        dens = len(self.blocks) / (n * n)
        return read, sym, dens


def render_icon(g, dark, comment):
    ic = Icon(dark, comment)
    s = g.s
    sep = max(6.0, s * 0.045)
    n = g.n
    if dark:
        for c in range(n):
            for r in range(n):
                if (c, r) in g.blocks:
                    continue
                x, y = g.cell_xy(c, r)
                fill = GOLD if (c, r) == g.gold else BONE
                ic.rect(x + sep / 2, y + sep / 2, s - sep, s - sep, fill)
    else:
        gx, gy = g.cell_xy(*g.gold)
        ic.rect(gx, gy, s, s, GOLD)
        for (c, r) in g.blocks:
            x, y = g.cell_xy(c, r)
            ic.rect(x, y, s, s, INK)
        x0, y0 = g.cell_xy(0, 0)
        for i in range(n + 1):
            ic.line(x0 + i * s, y0 - s, x0 + i * s, y0 + (n + 1) * s, sep, INK)
            ic.line(x0 - s, y0 + i * s, x0 + (n + 1) * s, y0 + i * s, sep, INK)
    return ic.svg()


def make_symmetric(n, core_off, seeds):
    """Block set = core blocks + seeds + all 180 partners, dropping (symmetrically)
    any that would land on a letter. Returns the extras only (beyond core blocks)."""
    cx, cy = core_off
    letters = {(cx + c, cy + r) for (c, r) in
               {(0, 0), (1, 0), (0, 1), (2, 1), (1, 2), (2, 2)}}
    core_b = {(cx + c, cy + r) for (c, r) in CORE_BLOCKS}
    closed = set()
    for (c, r) in set(core_b) | set(seeds):
        closed.add((c, r))
        closed.add((n - 1 - c, n - 1 - r))
    bad = {p for p in closed if p in letters}
    bad |= {(n - 1 - c, n - 1 - r) for (c, r) in bad}
    return sorted((closed - bad) - core_b)


def geom(n, frac):
    """Cell size + symmetric origin so the outer ring cuts at `frac` on all sides:
    visible = (n-2)*S + 2*(1-frac)*S = CANVAS."""
    s = CANVAS / ((n - 2) + 2 * (1 - frac))
    return s, -frac * s, -frac * s


def ascii_view(g):
    rows = []
    for r in range(g.n):
        row = []
        for c in range(g.n):
            row.append(g.letters.get((c, r), "#" if (c, r) in g.blocks else "."))
        rows.append(" ".join(row))
    return "\n".join(rows)


# crop-medium: 5x5, anti-diagonal core centered (offset 1,1), half-cell ring (cut 50%).
ICON_N = 5
ICON_S, ICON_GX, ICON_GY = geom(5, 0.50)
ICON_CORE_OFF = (1, 1)
# Outer blocks from one diagonal-mirror seed pair, closed under 180 symmetry:
# mirrored across the main diagonal so the four never read as a pinwheel.
ICON_EXTRA_BLOCKS = make_symmetric(5, ICON_CORE_OFF, [(1, 0), (0, 1)])


def emit_app_icon():
    g = CropGrid(ICON_N, ICON_S, ICON_GX, ICON_GY, ICON_CORE_OFF, ICON_EXTRA_BLOCKS)
    read, sym, dens = g.validate()
    comment = (f"Crossy flat crop-medium grid (wordless). Anti-diagonal core, its "
               f"letters retired; the frame slices the outer ring mid-cell. {ICON_N}x{ICON_N}, "
               f"cell {ICON_S:.0f}px, block density {dens:.2f}, 180-symmetric={sym}. "
               f"Full square; iOS masks the corners.")
    for dark, fn in [(False, "icon-light.svg"), (True, "icon-dark.svg")]:
        emit(os.path.join(HERE, "app-icon", fn), render_icon(g, dark, comment))
    print(f"app-icon: icon-light.svg + icon-dark.svg  wordless "
          f"skeleton={read} sym={sym} dens={dens:.2f}")


# ==========================================================================
# The grid mark: the 3x3 core alone, letters retired. Next to the
# wordmark the full CROSSY tile would say the name twice, so the lockup
# carries this fragment: three blocks stepping down the anti-diagonal to
# the one gold cell (the Y's cell). Grid lines run to the frame so the
# puzzle reads as continuing past the crop.
#
# Light: ink blocks and lines on the ground, open cells transparent.
# Dark: the paper glows. Bone plates for the open cells, gold for the Y's
# cell, the ground showing through as blocks and grid lines. Same treatment
# as the flat crop-medium grid in dark. The web drew it until the asleep
# mark, the post-game share image until 2026-12-13 and the browser
# extension until 2026-12-28; nothing ships it now.
# ==========================================================================

MARK_VB = 24      # the mark's native box; the lockup recipe is authored at 24
MARK_CELL = 8
MARK_LINE = 1.25  # grid line weight at 24; also the dark plate gap


def mark_cells():
    """Blocks, gold cell, and open cells of the 3x3, in mark coordinates."""
    blocks = [(c * MARK_CELL, r * MARK_CELL) for (c, r) in sorted(CORE_BLOCKS)]
    gold = (GOLD_CORE[0] * MARK_CELL, GOLD_CORE[1] * MARK_CELL)
    opens = [(c * MARK_CELL, r * MARK_CELL)
             for (c, r) in sorted(CORE) if (c, r) != GOLD_CORE]
    return blocks, gold, opens


def mark_grid_path():
    v = MARK_VB
    c = MARK_CELL
    return f"M{c} 0v{v}M{2 * c} 0v{v}M0 {c}h{v}M0 {2 * c}h{v}"


def rect_attrs(x, y, w, h):
    a = []
    if x:
        a.append(f'x="{fmt3(x)}"')
    if y:
        a.append(f'y="{fmt3(y)}"')
    a.append(f'width="{fmt3(w)}"')
    a.append(f'height="{fmt3(h)}"')
    return " ".join(a)


def plate_rect(cx, cy):
    """A dark-appearance plate: bleeds to the frame on outer sides, insets by
    half the line weight on interior sides, so the grid gap equals MARK_LINE."""
    h = MARK_LINE / 2
    x0 = cx + (h if cx > 0 else 0)
    y0 = cy + (h if cy > 0 else 0)
    x1 = cx + MARK_CELL - (h if cx + MARK_CELL < MARK_VB else 0)
    y1 = cy + MARK_CELL - (h if cy + MARK_CELL < MARK_VB else 0)
    return x0, y0, x1 - x0, y1 - y0


def mark_elements(dark, ink, bone, gold):
    """The mark's shapes as SVG element strings in the 24 viewBox space."""
    blocks, gold_cell, opens = mark_cells()
    out = []
    if dark:
        for (x, y) in opens:
            out.append(f'<rect {rect_attrs(*plate_rect(x, y))} fill="{bone}"/>')
        out.append(f'<rect {rect_attrs(*plate_rect(*gold_cell))} fill="{gold}"/>')
    else:
        for (x, y) in blocks:
            out.append(f'<rect {rect_attrs(x, y, MARK_CELL, MARK_CELL)} fill="{ink}"/>')
        gx, gy = gold_cell
        out.append(f'<rect {rect_attrs(gx, gy, MARK_CELL, MARK_CELL)} fill="{gold}"/>')
        out.append(f'<path d="{mark_grid_path()}" stroke="{ink}" '
                   f'stroke-width="{fmt3(MARK_LINE)}" fill="none"/>')
    return out


def svg_doc(w, h, body, comment=None):
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {fmt3(w)} {fmt3(h)}">']
    if comment:
        lines.append(f"  <!-- {comment} -->")
    lines += [f"  {el}" for el in body]
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def emit_mark():
    for dark, fn in [(False, "mark-light.svg"), (True, "mark-dark.svg")]:
        comment = ("The Crossy mark: the 3x3 core of the CROSSY crossword, letters "
                   "retired. " + ("Dark: bone plates on the Observatory ground, which "
                                  "shows through as blocks and grid lines."
                                  if dark else
                                  "Light: ink blocks and grid lines, the gold Y cell, "
                                  "open cells transparent."))
        emit(os.path.join(HERE, fn),
             svg_doc(MARK_VB, MARK_VB, mark_elements(dark, INK, BONE, GOLD), comment))
    print("mark: mark-light.svg + mark-dark.svg")


# ==========================================================================
# The asleep mark: Crosstopher asleep, the web's mark (favicon and header).
# The iOS icon is him awake, a Blender render (app-icon/crosstopher/). The
# identity rule: a 3D render wherever his face can be seen, roughly 64px and
# up; below that, this flat mark of him asleep. His eyes are shut, and shut
# eyes are thinner than a pixel under 64px, so they are not drawn at all: a
# tilted ink square in front of the gold cell, his right side against it.
#
# Light: his ink glaze on the gold. Dark: moonlight. A lit copy of him sits
# behind him, raised and turned a hair, so one sliver of bone shows along
# his top edge and the gold closes his right side. No outline, no glint, no
# gradient: flat fills only.
#
# Geometry in the mark's 32 box (it is drawn at 24 in the header). Each
# shape is a rounded square: centre, side, turn in degrees about its own
# centre, corner radius as a fraction of the side.
# ==========================================================================

ASLEEP_VB = 32
ASLEEP_GOLD = dict(cx=22.7, cy=15.5, side=18, turn=4, r=0.17)    # the cell beside him
ASLEEP_BODY = dict(cx=12.2, cy=17, side=23.2, turn=-5, r=0.17)   # him, leaning
MOON_LIFT = 0.05   # the lit copy's rise, as a fraction of his side
MOON_TURN = -1.2   # and its extra turn, degrees, about his centre
ASLEEP_SIZES = (16, 32)   # the favicon reductions


def asleep_moon():
    """The lit copy: his square raised MOON_LIFT in his own frame, turned
    MOON_TURN about his centre. Returned as the same centre/side/turn spec."""
    b = ASLEEP_BODY
    t = math.radians(MOON_TURN)
    ux, uy = MOON_LIFT * math.sin(t), -MOON_LIFT * math.cos(t)   # (0, -lift) turned
    lean = math.radians(b["turn"])
    dx = b["side"] * (ux * math.cos(lean) - uy * math.sin(lean))
    dy = b["side"] * (ux * math.sin(lean) + uy * math.cos(lean))
    return dict(cx=b["cx"] + dx, cy=b["cy"] + dy, side=b["side"],
                turn=b["turn"] + MOON_TURN, r=b["r"])


def turned_square(spec):
    """SVG attributes (no fill) for a rounded square turned about its centre."""
    h = spec["side"] / 2
    return (f'x="{fmt3(spec["cx"] - h)}" y="{fmt3(spec["cy"] - h)}" '
            f'width="{fmt3(spec["side"])}" height="{fmt3(spec["side"])}" '
            f'rx="{fmt3(spec["r"] * spec["side"])}" '
            f'transform="rotate({fmt3(spec["turn"])} {fmt3(spec["cx"])} {fmt3(spec["cy"])})"')


def asleep_elements(dark):
    """The asleep mark's shapes, back to front, in the 32 box."""
    out = [f'<rect {turned_square(ASLEEP_GOLD)} fill="{CURSOR_GOLD}"/>']
    if dark:
        out.append(f'<rect {turned_square(asleep_moon())} fill="{BONE}"/>')
    out.append(f'<rect {turned_square(ASLEEP_BODY)} fill="{GLAZE_NIGHT if dark else GLAZE}"/>')
    return out


def sized_svg(size, body, comment):
    """A 32-box mark at a nominal pixel size (the favicon reductions)."""
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {ASLEEP_VB} {ASLEEP_VB}" '
             f'width="{size}" height="{size}">', f"  <!-- {comment} -->"]
    lines += [f"  {el}" for el in body]
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def emit_asleep():
    d = os.path.join(HERE, "asleep")
    os.makedirs(d, exist_ok=True)
    for dark in (False, True):
        mode = "dark" if dark else "light"
        how = ("Dark: moonlight, a sliver of bone along his top edge; no outline."
               if dark else "Light: his ink glaze on the gold.")
        comment = ("The asleep mark: Crosstopher asleep, a tilted ink square in front of "
                   f"the gold cell, his shut eyes not drawn below 64px. {how} "
                   "Emitted by generate.py.")
        emit(os.path.join(d, f"mark-{mode}.svg"),
             svg_doc(ASLEEP_VB, ASLEEP_VB, asleep_elements(dark), comment))
        # The reductions are the mark unchanged: with no eyes there is nothing to
        # hint. At 16 the moonlight is about half a pixel and the gold carries it.
        for size in ASLEEP_SIZES:
            red = (f"The asleep mark at {size}px, the mark unchanged (no eyes to "
                   f"hint). {how} Emitted by generate.py.")
            emit(os.path.join(d, f"favicon-{size}-{mode}.svg"),
                 sized_svg(size, asleep_elements(dark), red))
    print("asleep: mark-{light,dark}.svg + favicon-{16,32}-{light,dark}.svg")


def emit_favicon():
    """The web favicon: the asleep mark, scheme-aware. The favicon cannot see the
    app's data-theme, so it keys on prefers-color-scheme; no ground, the tab is
    the ground."""
    path = os.path.join(REPO, "apps", "web", "public", "favicon.svg")
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {ASLEEP_VB} {ASLEEP_VB}">
  <!-- The asleep mark: Crosstopher asleep, a tilted ink square in front of the
       gold cell, his shut eyes not drawn at favicon sizes. Light is his ink
       glaze on the gold; dark adds moonlight, one sliver of bone along his top
       edge, in place of any outline. Emitted by docs/design/logo/generate.py;
       edit the generator, not this file. -->
  <style>
    .moon {{ display: none; }}
    .body {{ fill: {GLAZE}; }}
    @media (prefers-color-scheme: dark) {{
      .moon {{ display: inline; }}
      .body {{ fill: {GLAZE_NIGHT}; }}
    }}
  </style>
  <rect {turned_square(ASLEEP_GOLD)} fill="{CURSOR_GOLD}"/>
  <rect class="moon" {turned_square(asleep_moon())} fill="{BONE}"/>
  <rect class="body" {turned_square(ASLEEP_BODY)}/>
</svg>
"""
    emit(path, svg)
    print(f"favicon: {os.path.relpath(path, REPO)}")


# ==========================================================================
# Wordmark: Crossy in Harfang Pro (normal 600), outlined to paths so the
# lockup renders identically everywhere; live text through Typekit is
# render-unstable and falls back when the kit does not load. The outlines,
# advances and GPOS kerning live in wordmark_data.py, extracted once from
# the project's own Adobe Fonts kit by extract_wordmark.py. Tracked
# -0.00625em, exactly the live recipe.
# ==========================================================================

import wordmark_data as wd

TYPE_SIZE = 18                      # the lockup recipe: type 18 next to mark 24
TRACKING = -0.00625 * TYPE_SIZE     # CSS letter-spacing, applied between letters
LOCKUP_GAP = 6                      # mark box to type origin (horizontal),
                                    # mark bottom to cap top (stacked)


class Wordmark:
    """Glyph layout for wordmark_data at TYPE_SIZE, in lockup coordinates.

    Vertical recipe: the live lockup center-aligns the mark box (24) and the
    text box (18, leading-none). With Harfang's metrics (ascent 947, descent
    275, upem 1000) the browser places the baseline at
    (24 - 18) / 2 + 18 * (947 - (947 + 275 - 1000) / 2) / 1000 = 18.048
    below the top of the mark box. The SVG bakes that in.
    """

    def __init__(self):
        self.scale = TYPE_SIZE / wd.UPEM
        half_leading = (wd.UPEM - (wd.ASCENT - wd.DESCENT + wd.LINE_GAP)) / 2
        self.baseline = ((MARK_VB - TYPE_SIZE) / 2
                         + (half_leading + wd.ASCENT) * self.scale)
        self.cap = wd.CAP_HEIGHT * self.scale
        self.glyphs = []   # (path d in font units, pen x in px)
        pen_x = 0.0
        ink_lo, ink_hi, ink_top, ink_bot = 1e9, -1e9, -1e9, 1e9
        for i, (ch, adv, kern, bounds, d) in enumerate(wd.GLYPHS):
            self.glyphs.append((d, pen_x))
            x0, y0, x1, y1 = bounds
            ink_lo = min(ink_lo, pen_x + x0 * self.scale)
            ink_hi = max(ink_hi, pen_x + x1 * self.scale)
            ink_top = max(ink_top, y1 * self.scale)
            ink_bot = min(ink_bot, y0 * self.scale)
            pen_x += adv * self.scale
            if i < len(wd.GLYPHS) - 1:
                pen_x += kern * self.scale + TRACKING
        self.advance = pen_x
        self.ink_lo, self.ink_hi = ink_lo, ink_hi      # x, relative to pen 0
        self.ink_top, self.ink_bot = ink_top, ink_bot  # y, relative to baseline

    def elements(self, color, dx=0.0, baseline=None):
        base = self.baseline if baseline is None else baseline
        s = fmt3(self.scale)
        out = [f'<g fill="{color}">']
        for d, pen_x in self.glyphs:
            out.append(f'  <path transform="translate({fmt3(dx + pen_x)} {fmt3(base)}) '
                       f'scale({s} -{s})" d="{d}"/>')
        out.append("</g>")
        return out


def emit_wordmark(wm):
    for dark, fn in [(False, "wordmark-light.svg"), (True, "wordmark-dark.svg")]:
        color = BONE if dark else INK
        comment = (f"Crossy, {wd.FONT} ({wd.VERSION}) outlined; GPOS-kerned, tracked "
                   f"-0.00625em. Authored in the lockup band: 24 tall, baseline "
                   f"{fmt3(wm.baseline)}. Emitted by generate.py.")
        emit(os.path.join(HERE, fn), svg_doc(wm.advance, MARK_VB, wm.elements(color), comment))
    print(f"wordmark: wordmark-light.svg + wordmark-dark.svg  "
          f"advance={wm.advance:.2f} cap={wm.cap:.2f} baseline={wm.baseline:.2f}")


def emit_lockups(wm):
    # Horizontal: mark 24, gap 6 to the type origin, type 18 on baseline 16.23.
    w = MARK_VB + LOCKUP_GAP + wm.advance
    for dark, fn in [(False, "lockup-horizontal-light.svg"),
                     (True, "lockup-horizontal-dark.svg")]:
        ink = BONE if dark else INK
        body = mark_elements(dark, INK, BONE, GOLD) + \
            wm.elements(ink, dx=MARK_VB + LOCKUP_GAP)
        comment = ("The Crossy lockup: mark 24, gap 6, Crossy 18 SemiBold. "
                   "Emitted by generate.py.")
        emit(os.path.join(HERE, fn), svg_doc(w, MARK_VB, body, comment))
    # Stacked: mark centered over the word ink, gap 6 from mark bottom to cap top
    # (cap overshoot included, so the optical gap holds).
    ink_w = wm.ink_hi - wm.ink_lo
    baseline = MARK_VB + LOCKUP_GAP + wm.ink_top
    h = baseline - wm.ink_bot
    mark_x = (ink_w - MARK_VB) / 2
    for dark, fn in [(False, "lockup-stacked-light.svg"),
                     (True, "lockup-stacked-dark.svg")]:
        ink = BONE if dark else INK
        body = [f'<g transform="translate({fmt3(mark_x)} 0)">']
        body += [f"  {el}" for el in mark_elements(dark, INK, BONE, GOLD)]
        body.append("</g>")
        body += wm.elements(ink, dx=-wm.ink_lo, baseline=baseline)
        comment = ("The Crossy stacked lockup: mark 24 centered over the word, "
                   "gap 6 to the cap line. Emitted by generate.py.")
        emit(os.path.join(HERE, fn), svg_doc(ink_w, h, body, comment))
    print(f"lockups: horizontal {fmt3(w)}x24, stacked {fmt3(ink_w)}x{fmt3(h)}")


def asleep_lockup_body(dark, wm):
    """The web header: the asleep mark in the 24 box, gap 6, Crossy 18. The
    same recipe as the grid lockup; only the mark changed."""
    body = [f'<g transform="scale({fmt3(MARK_VB / ASLEEP_VB)})">']
    body += [f"  {el}" for el in asleep_elements(dark)]
    body.append("</g>")
    return body + wm.elements(BONE if dark else INK, dx=MARK_VB + LOCKUP_GAP)


def emit_asleep_lockups(wm):
    w = MARK_VB + LOCKUP_GAP + wm.advance
    for dark in (False, True):
        mode = "dark" if dark else "light"
        comment = ("The Crossy lockup as the web header draws it: the asleep mark at 24, "
                   "gap 6, Crossy 18 SemiBold. Emitted by generate.py.")
        emit(os.path.join(HERE, "asleep", f"lockup-{mode}.svg"),
             svg_doc(w, MARK_VB, asleep_lockup_body(dark, wm), comment))
    print(f"asleep lockups: {fmt3(w)}x24")


# ==========================================================================
# Platform exports (exports/): the brand set as each platform takes it.
#
#   exports/web/crossy-<asset>-{light,dark}.svg
#   exports/ios/Brand.xcassets/<Asset>.imageset   one SVG per appearance,
#       single scale, Preserve Vector Data: light is Any, dark is Dark
#   exports/android/drawable{,-night}/crossy_<asset>.xml   VectorDrawable
#
# The assets: the wordmark, the asleep mark, and the asleep mark's two
# lockups. Every file is the same geometry baked to plain filled paths: no
# transforms, no CSS, no strokes, one path per fill. That is the subset all
# three renderers draw alike (Xcode's SVG importer and VectorDrawable both
# drop features the browser keeps), so nothing here can look right on one
# platform and wrong on another.
#
# The wordmark and the stacked lockup are cropped to their ink, so layout
# owns the clear space; the mark keeps its 32 box and the horizontal lockup
# its 24 band, the frames the web already draws them in. Nominal sizes are
# points on iOS, dp on Android and px on the web; each scales cleanly.
# ==========================================================================

EXPORTS = os.path.join(HERE, "exports")
KAPPA = 0.5522847498   # cubic handle length for a quarter circle

# The wordmark export is set at the size iOS and Android Welcome set the name.
WORDMARK_EXPORT_SIZE = 30

# The stacked lockup, asleep: the mark centered over the word's ink. The
# horizontal lockup is the header recipe (mark 24, gap 6, type 18); stacked
# gives the mark more room, since it leads instead of sitting beside.
STACK_TYPE = 24     # the word's type size
STACK_MARK = 36     # the mark's box (its 32 box, scaled)
STACK_GAP = 0.6     # mark ink to the word's cap top, as a fraction of the cap height

# Clear space and minimum size, the numbers the brand sheet and README state.
# Clear space is measured in the wordmark's x-height (the height of its o) at
# the size it is set; the mark's is a third of its box (the logo rule).
CLEAR_X_HEIGHTS = 1
MIN_WORDMARK_TYPE = 14   # px/pt type size; below it Harfang's hairlines break up
MIN_MARK = 16            # px, the favicon
MIN_LOCKUP_MARK = 20     # px, the mark's box in a lockup


# ---------------------------------------------------- path baking (affine)

def m_mul(p, q):
    """p after q, for affine (a, b, c, d, e, f): x' = ax + cy + e, y' = bx + dy + f."""
    a1, b1, c1, d1, e1, f1 = p
    a2, b2, c2, d2, e2, f2 = q
    return (a1 * a2 + c1 * b2, b1 * a2 + d1 * b2,
            a1 * c2 + c1 * d2, b1 * c2 + d1 * d2,
            a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1)


def m_chain(*ms):
    out = (1, 0, 0, 1, 0, 0)
    for m in ms:
        out = m_mul(out, m)
    return out


def m_move(x, y):
    return (1, 0, 0, 1, x, y)


def m_scale(sx, sy=None):
    return (sx, 0, 0, sx if sy is None else sy, 0, 0)


def m_turn(deg, cx, cy):
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)
    return m_chain(m_move(cx, cy), (c, s, -s, c, 0, 0), m_move(-cx, -cy))


def m_apply(m, pt):
    a, b, c, d, e, f = m
    x, y = pt
    return (a * x + c * y + e, b * x + d * y + f)


NUM = r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?"


def parse_path(d):
    """Absolute M/L/H/V/C/Z path data (the font outlines' subset) to a list of
    (cmd, points) using only M, L, C and Z. Implicit repeats are honoured."""
    toks = re.findall(r"[A-Za-z]|" + NUM, d)
    out, i, cmd = [], 0, None
    cur = start = (0.0, 0.0)
    arity = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6}
    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
            assert cmd in arity or cmd == "Z", f"unsupported path command {cmd}"
            if cmd == "Z":
                out.append(("Z", []))
                cur = start
                continue
        v = [float(t) for t in toks[i:i + arity[cmd]]]
        i += arity[cmd]
        if cmd == "M":
            cur = start = (v[0], v[1])
            out.append(("M", [cur]))
            cmd = "L"   # further pairs after an M are line-tos
        elif cmd == "L":
            cur = (v[0], v[1])
            out.append(("L", [cur]))
        elif cmd == "H":
            cur = (v[0], cur[1])
            out.append(("L", [cur]))
        elif cmd == "V":
            cur = (cur[0], v[0])
            out.append(("L", [cur]))
        else:
            pts = [(v[0], v[1]), (v[2], v[3]), (v[4], v[5])]
            cur = pts[2]
            out.append(("C", pts))
    return out


def rounded_square(spec):
    """The asleep mark's turned rounded square as path commands, its corners
    quarter circles drawn as cubics, turned about its centre."""
    h, r = spec["side"] / 2, spec["r"] * spec["side"]
    x0, y0 = spec["cx"] - h, spec["cy"] - h
    x1, y1 = spec["cx"] + h, spec["cy"] + h
    k = r * KAPPA
    cmds = [("M", [(x0 + r, y0)]), ("L", [(x1 - r, y0)]),
            ("C", [(x1 - r + k, y0), (x1, y0 + r - k), (x1, y0 + r)]),
            ("L", [(x1, y1 - r)]),
            ("C", [(x1, y1 - r + k), (x1 - r + k, y1), (x1 - r, y1)]),
            ("L", [(x0 + r, y1)]),
            ("C", [(x0 + r - k, y1), (x0, y1 - r + k), (x0, y1 - r)]),
            ("L", [(x0, y0 + r)]),
            ("C", [(x0, y0 + r - k), (x0 + r - k, y0), (x0 + r, y0)]),
            ("Z", [])]
    return transform(cmds, m_turn(spec["turn"], spec["cx"], spec["cy"]))


def transform(cmds, m):
    return [(c, [m_apply(m, p) for p in pts]) for c, pts in cmds]


def path_d(cmds):
    out = []
    for c, pts in cmds:
        out.append(c + " ".join(f"{fmt3(x)} {fmt3(y)}" for x, y in pts))
    return "".join(out)


def ink_bounds(shapes):
    """Tight bounds of filled shapes, sampling each cubic (control points
    alone overstate a rounded corner)."""
    xs, ys = [], []
    for cmds, _ in shapes:
        cur = (0.0, 0.0)
        for c, pts in cmds:
            if c == "C":
                p0, p1, p2, p3 = cur, *pts
                for i in range(33):
                    t = i / 32
                    u = 1 - t
                    xs.append(u ** 3 * p0[0] + 3 * u * u * t * p1[0]
                              + 3 * u * t * t * p2[0] + t ** 3 * p3[0])
                    ys.append(u ** 3 * p0[1] + 3 * u * u * t * p1[1]
                              + 3 * u * t * t * p2[1] + t ** 3 * p3[1])
            for p in pts:
                if c != "C":
                    xs.append(p[0])
                    ys.append(p[1])
            if pts:
                cur = pts[-1]
    return min(xs), min(ys), max(xs), max(ys)


# ------------------------------------------------------- the baked shapes

def wordmark_shapes(wm, size, color, m=(1, 0, 0, 1, 0, 0)):
    """Crossy at type `size`, pen origin at (0, 0) on the baseline, y down."""
    k = size / TYPE_SIZE   # wm is laid out at TYPE_SIZE
    cmds = []
    for d, pen_x in wm.glyphs:
        glyph = m_chain(m, m_scale(k), m_move(pen_x, 0), m_scale(wm.scale, -wm.scale))
        cmds += transform(parse_path(d), glyph)
    return [(cmds, color)]


def asleep_shapes(dark, m=(1, 0, 0, 1, 0, 0)):
    """The asleep mark in its 32 box, back to front."""
    specs = [(ASLEEP_GOLD, CURSOR_GOLD)]
    if dark:
        specs.append((asleep_moon(), BONE))
    specs.append((ASLEEP_BODY, GLAZE_NIGHT if dark else GLAZE))
    return [(transform(rounded_square(s), m), fill) for s, fill in specs]


def wordmark_box(wm, size):
    """The word's ink at type `size`, relative to pen origin and baseline (y down)."""
    k = size / TYPE_SIZE
    return wm.ink_lo * k, -wm.ink_top * k, wm.ink_hi * k, -wm.ink_bot * k


def export_wordmark(wm, dark):
    x0, y0, x1, y1 = wordmark_box(wm, WORDMARK_EXPORT_SIZE)
    shapes = wordmark_shapes(wm, WORDMARK_EXPORT_SIZE, BONE if dark else INK,
                             m_move(-x0, -y0))
    return x1 - x0, y1 - y0, shapes


def export_mark(dark):
    return ASLEEP_VB, ASLEEP_VB, asleep_shapes(dark)


def export_lockup_horizontal(wm, dark):
    """The web header's recipe: the mark's 32 box at 24, gap 6, Crossy 18 on
    baseline 18.048 of the 24 band (Wordmark's docstring)."""
    mark = asleep_shapes(dark, m_scale(MARK_VB / ASLEEP_VB))
    word = wordmark_shapes(wm, TYPE_SIZE, BONE if dark else INK,
                           m_move(MARK_VB + LOCKUP_GAP, wm.baseline))
    return MARK_VB + LOCKUP_GAP + wm.advance, MARK_VB, mark + word


def export_lockup_stacked(wm, dark):
    """The mark over the word, both centered on their ink, cropped to ink."""
    k = STACK_MARK / ASLEEP_VB
    # Measured on the dark mark (the moonlight rises above him) in both modes,
    # so light and dark share one frame and a theme change moves nothing.
    mx0, my0, mx1, my1 = ink_bounds(asleep_shapes(True, m_scale(k)))
    wx0, wy0, wx1, wy1 = wordmark_box(wm, STACK_TYPE)
    cap = wd.CAP_HEIGHT * STACK_TYPE / wd.UPEM
    width = max(mx1 - mx0, wx1 - wx0)
    # Word: ink centered, its cap top STACK_GAP caps under the mark's ink.
    base_y = (my1 - my0) + STACK_GAP * cap - wy0
    word_dx = (width - (wx1 - wx0)) / 2 - wx0
    mark_dx = (width - (mx1 - mx0)) / 2 - mx0
    mark = asleep_shapes(dark, m_chain(m_move(mark_dx, -my0), m_scale(k)))
    word = wordmark_shapes(wm, STACK_TYPE, BONE if dark else INK, m_move(word_dx, base_y))
    return width, base_y + wy1, mark + word


def merged(shapes):
    """One path per fill, in first-seen (back to front) order."""
    order, by_fill = [], {}
    for cmds, fill in shapes:
        if fill not in by_fill:
            order.append(fill)
            by_fill[fill] = []
        by_fill[fill] += cmds
    return [(by_fill[f], f) for f in order]


def web_svg(w, h, shapes, comment):
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{fmt3(w)}" height="{fmt3(h)}" '
             f'viewBox="0 0 {fmt3(w)} {fmt3(h)}">', f"  <!-- {comment} -->"]
    lines += [f'  <path fill="{fill}" d="{path_d(cmds)}"/>' for cmds, fill in merged(shapes)]
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def vector_drawable(w, h, shapes, comment):
    lines = ['<?xml version="1.0" encoding="utf-8"?>', f"<!-- {comment} -->",
             '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
             f'    android:width="{fmt3(w)}dp"', f'    android:height="{fmt3(h)}dp"',
             f'    android:viewportWidth="{fmt3(w)}"', f'    android:viewportHeight="{fmt3(h)}">']
    for cmds, fill in merged(shapes):
        lines.append(f'    <path android:fillColor="#FF{fill[1:].upper()}"')
        lines.append(f'        android:pathData="{path_d(cmds)}"/>')
    lines.append("</vector>")
    return "\n".join(lines) + "\n"


def imageset_contents(name):
    """Light as Any, dark as Dark: SwiftUI picks by the environment's colour scheme."""
    return (
        "{\n"
        '  "images" : [\n'
        "    {\n"
        f'      "filename" : "{name}-light.svg",\n'
        '      "idiom" : "universal"\n'
        "    },\n"
        "    {\n"
        '      "appearances" : [\n'
        "        {\n"
        '          "appearance" : "luminosity",\n'
        '          "value" : "dark"\n'
        "        }\n"
        "      ],\n"
        f'      "filename" : "{name}-dark.svg",\n'
        '      "idiom" : "universal"\n'
        "    }\n"
        "  ],\n"
        '  "info" : {\n'
        '    "author" : "xcode",\n'
        '    "version" : 1\n'
        "  },\n"
        '  "properties" : {\n'
        '    "preserves-vector-representation" : true\n'
        "  }\n"
        "}\n")


CATALOG_CONTENTS = '{\n  "info" : {\n    "author" : "xcode",\n    "version" : 1\n  }\n}\n'

# (slug, iOS image set, what it is)
BRAND_ASSETS = [
    ("wordmark", "CrossyWordmark", "Crossy in Harfang Pro SemiBold, outlined, cropped to ink"),
    ("mark", "CrossyMark", "the asleep mark in its 32 box"),
    ("lockup-horizontal", "CrossyLockupHorizontal",
     "the asleep mark at 24, gap 6, Crossy 18: the web header's recipe"),
    ("lockup-stacked", "CrossyLockupStacked",
     f"the asleep mark at {STACK_MARK} over Crossy {STACK_TYPE}, cropped to ink"),
]


def brand_asset(wm, slug, dark):
    if slug == "wordmark":
        return export_wordmark(wm, dark)
    if slug == "mark":
        return export_mark(dark)
    if slug == "lockup-horizontal":
        return export_lockup_horizontal(wm, dark)
    return export_lockup_stacked(wm, dark)


# The apps carry copies of exports they draw, where their build expects them
# (export folder -> app folder, every file in it). A copy is refreshed on every
# run and held to the export under --check, so an app never drifts from the
# kit. A pair is skipped until its app folder exists, so an app adopts an asset
# by committing the copy once.
APP_COPIES = [
    ("ios/Brand.xcassets/CrossyWordmark.imageset",
     "apps/ios/Sources/CrossyUI/Resources/Brand.xcassets/CrossyWordmark.imageset"),
    ("android/drawable", "apps/android/ui/src/main/res/drawable"),
    ("android/drawable-night", "apps/android/ui/src/main/res/drawable-night"),
]
APP_COPY_ONLY = {"android/drawable": ["crossy_wordmark.xml"],
                 "android/drawable-night": ["crossy_wordmark.xml"]}


def emit_exports(wm):
    out = {}   # path under exports/ -> text
    out["ios/Brand.xcassets/Contents.json"] = CATALOG_CONTENTS
    sizes = []
    for slug, imageset, what in BRAND_ASSETS:
        res = slug.replace("-", "_")
        for dark in (False, True):
            mode = "dark" if dark else "light"
            w, h, shapes = brand_asset(wm, slug, dark)
            note = (f"{what[0].upper()}{what[1:]}, {mode}. Nominal {fmt3(w)} x {fmt3(h)}. "
                    "Emitted by docs/design/logo/generate.py; edit the generator, not this file.")
            out[f"web/crossy-{slug}-{mode}.svg"] = web_svg(w, h, shapes, note)
            out[f"ios/Brand.xcassets/{imageset}.imageset/{slug}-{mode}.svg"] = \
                web_svg(w, h, shapes, note)
            night = "drawable-night" if dark else "drawable"
            out[f"android/{night}/crossy_{res}.xml"] = vector_drawable(w, h, shapes, note)
        out[f"ios/Brand.xcassets/{imageset}.imageset/Contents.json"] = imageset_contents(slug)
        sizes.append(f"{slug} {fmt3(w)}x{fmt3(h)}")
    for rel, text in out.items():
        emit(os.path.join(EXPORTS, rel), text)
    print("exports: web, ios Brand.xcassets, android drawable{,-night}: " + ", ".join(sizes))

    copied = []
    for src, dst in APP_COPIES:
        if not os.path.isdir(os.path.join(REPO, dst)):
            continue
        names = APP_COPY_ONLY.get(src) or sorted(
            r[len(src) + 1:] for r in out if r.startswith(src + "/"))
        for name in names:
            emit(os.path.join(REPO, dst, name), out[f"{src}/{name}"])
            copied.append(os.path.join(dst, name))
    print(f"app copies: {len(copied)} file(s)" + "".join(f"\n  {c}" for c in copied))


# ==========================================================================
# Previews: square compositions on the grounds, sized for qlmanage (which
# renders square viewBoxes 1:1). render.sh rasterizes these to preview/*.png.
# ==========================================================================

PREVIEW_VB = 512


def preview_doc(inner_body, w, h, dark):
    scale = (0.72 * PREVIEW_VB) / w
    if h * scale > 0.5 * PREVIEW_VB:
        scale = (0.5 * PREVIEW_VB) / h
    tx = (PREVIEW_VB - w * scale) / 2
    ty = (PREVIEW_VB - h * scale) / 2
    body = [
        f'<rect width="{PREVIEW_VB}" height="{PREVIEW_VB}" '
        f'fill="{GROUND_D if dark else GROUND_L}"/>',
        f'<g transform="translate({fmt3(tx)} {fmt3(ty)}) scale({fmt3(scale)})">',
    ]
    body += [f"  {el}" for el in inner_body]
    body.append("</g>")
    return svg_doc(PREVIEW_VB, PREVIEW_VB, body)


def emit_previews(wm, outdir):
    os.makedirs(outdir, exist_ok=True)
    w_h = MARK_VB + LOCKUP_GAP + wm.advance
    ink_w = wm.ink_hi - wm.ink_lo
    baseline = MARK_VB + LOCKUP_GAP + wm.ink_top
    h_s = baseline - wm.ink_bot
    mark_x = (ink_w - MARK_VB) / 2
    for dark in (False, True):
        ink = BONE if dark else INK
        horiz = mark_elements(dark, INK, BONE, GOLD) + \
            wm.elements(ink, dx=MARK_VB + LOCKUP_GAP)
        stack = [f'<g transform="translate({fmt3(mark_x)} 0)">']
        stack += [f"  {el}" for el in mark_elements(dark, INK, BONE, GOLD)]
        stack.append("</g>")
        stack += wm.elements(ink, dx=-wm.ink_lo, baseline=baseline)
        mode = "dark" if dark else "light"
        for name, body, w, h in [
            (f"lockup-asleep-{mode}", asleep_lockup_body(dark, wm), w_h, MARK_VB),
            (f"lockup-horizontal-{mode}", horiz, w_h, MARK_VB),
            (f"lockup-stacked-{mode}", stack, ink_w, h_s),
        ]:
            emit(os.path.join(outdir, name + ".svg"), preview_doc(body, w, h, dark))
    print(f"previews: 6 SVGs in {outdir}")


# ==========================================================================
# Drift check: the web mark (apps/web/src/ui/primitives.tsx, AsleepMark)
# carries the asleep mark by hand (it is JSX, switching on the app theme).
# Assert its numbers and fills still match this generator.
# ==========================================================================

def check_web_mark():
    path = os.path.join(REPO, "apps", "web", "src", "ui", "primitives.tsx")
    with open(path) as fh:
        tsx = " ".join(fh.read().split())  # prettier wraps attributes; flatten
    want = [f'viewBox="0 0 {ASLEEP_VB} {ASLEEP_VB}"']
    for spec, fill in [(ASLEEP_GOLD, CURSOR_GOLD), (asleep_moon(), BONE),
                       (ASLEEP_BODY, GLAZE), (ASLEEP_BODY, GLAZE_NIGHT)]:
        want.append(f'{turned_square(spec)} fill="{fill}"')
    missing = [w for w in want if w not in tsx]
    if missing:
        sys.exit("web mark drifted from the asleep mark; missing in "
                 f"primitives.tsx: {missing}")
    print("web mark: primitives.tsx matches the asleep mark")


# The share card's lockup (packages/share-card/src/brand.ts) carries the
# asleep mark too, as string data with its fills named in BRAND. Assert the
# geometry, the 24-in-32 scale and every fill it names.
def check_share_card_mark():
    path = os.path.join(REPO, "packages", "share-card", "src", "brand.ts")
    with open(path) as fh:
        ts = " ".join(fh.read().split())  # prettier wraps; flatten
    want = [f'<g transform="scale({fmt3(MARK_VB / ASLEEP_VB)})">']
    want += [turned_square(spec) for spec in (ASLEEP_GOLD, asleep_moon(), ASLEEP_BODY)]
    want += [f'"{fill}"' for fill in (CURSOR_GOLD, BONE, GLAZE, GLAZE_NIGHT)]
    missing = [w for w in want if w not in ts]
    if missing:
        sys.exit("share card mark drifted from the asleep mark; missing in "
                 f"brand.ts: {missing}")
    print("share card mark: brand.ts matches the asleep mark")


# The browser extension draws the asleep lockup in its two pages and the bare
# mark in the pill it adds to a crossword page. The sign-in callback the web
# hosts for Safari draws the mark too, its fills named as CSS properties.
def check_extension_marks(wm):
    def flat(*parts):
        with open(os.path.join(REPO, *parts)) as fh:
            return " ".join(fh.read().split()).lower()   # prettier wraps; flatten

    mark = [f'viewBox="0 0 {ASLEEP_VB} {ASLEEP_VB}"']
    mark += [f'{turned_square(spec)} fill="{fill}"'
             for spec, fill in [(ASLEEP_GOLD, CURSOR_GOLD), (asleep_moon(), BONE),
                                (ASLEEP_BODY, GLAZE), (ASLEEP_BODY, GLAZE_NIGHT)]]
    word = [f'viewBox="0 0 {fmt3(wm.advance)} {MARK_VB}"']
    word += [el.strip()[:-2] for el in wm.elements("currentColor") if "<path" in el]
    pages = {
        ("apps", "extension", "public", "popup.html"): mark + word,
        ("apps", "extension", "public", "options.html"): mark + word,
        ("apps", "extension", "public", "ui.css"): [f"color: {INK};", f"color: {BONE};"],
        ("apps", "extension", "src", "pill", "mount.ts"): mark,
        ("apps", "web", "public", "auth-ext-callback.html"):
            [turned_square(s) for s in (ASLEEP_GOLD, asleep_moon(), ASLEEP_BODY)]
            + [f"--gold: {CURSOR_GOLD};", f"--glaze: {GLAZE};", f"--glaze: {GLAZE_NIGHT};",
               f'fill="{BONE}"'],
    }
    for parts, want in pages.items():
        text = flat(*parts)
        missing = [w for w in want if w.lower() not in text]
        if missing:
            sys.exit(f"{'/'.join(parts)} drifted from the asleep mark; missing: {missing}")
    # The callback hides the moonlight by default and shows it at night. The two rules weigh
    # the same, so the night one has to come last or the moonlight never shows.
    page = flat("apps", "web", "public", "auth-ext-callback.html")
    if page.rindex(".mark .moon { display: inline; }") < page.rindex(".mark .moon { display: none; }"):
        sys.exit("auth-ext-callback.html: the moonlight never shows; its night rule is overridden")
    print("extension marks: the popup, options, pill and sign-in callback match the asleep mark")


def main():
    emit_app_icon()
    emit_mark()
    emit_asleep()
    emit_favicon()
    wm = Wordmark()
    emit_wordmark(wm)
    emit_lockups(wm)
    emit_asleep_lockups(wm)
    emit_exports(wm)
    if len(sys.argv) > 2 and sys.argv[1] == "--previews":
        emit_previews(wm, sys.argv[2])
    check_web_mark()
    check_share_card_mark()
    check_extension_marks(wm)
    if CHECK:
        if STALE:
            sys.exit("generated files are stale; run python3 docs/design/logo/generate.py "
                     "and commit the result:\n  " + "\n  ".join(STALE))
        print("check: every generated file matches the generator")


if __name__ == "__main__":
    main()
