"""The titles reveal's stage with an animal on it, drawn flat from stills the way the web draws it
(apps/web/src/endgame/titles: RevealStage, RevealBoard, Porcelain, anvil, glaze). Nothing here is
3D: the board is rectangles, the tiles are the shipped kiln stills, the figure is post.py's stills
laid over its square. So every picture and clip this makes is one an app could make.

  python3 stage.py stills STILLS_DIR KILN_DIR FONTS_DIR OUT_DIR [--renders DIR]
  python3 stage.py clip   STILLS_DIR KILN_DIR FONTS_DIR OUT.mp4 --card NAME --renders DIR
                          [--arrival thrown|rise] [--form tv|phone]

STILLS_DIR is post.py's output, KILN_DIR the tile's four stills (apps/web/src/endgame/titles/kiln),
FONTS_DIR the repo's apps/api/src/share/fonts, --renders scene.py's output (the thrown frames).
"""
import argparse, contextlib, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import post
import figures

# The party TV's night board (apps/web/src/party/tv/tv.css) and the reveal's own numbers.
GROUND, CELL, BLOCK, STROKE = "#121118", "#3b3c47", "#0c0b10", "#4b4c58"
LETTER, MUTED, TILE_INK = "#edeae2", "#a3a5b4", "#17161a"
DIM, SOCKET, SCRIM = 0.84, 0.92, 0.55
HALF, RC, FRAME, GROW, LEAN, CAST = 0.47, 0.11, 1.6, 0.12, (-0.03, -0.06), 0.13
# Where a figure's foot is in its still (scene.py's camera), and how far below its square's centre
# it stands, so the figure sits inside the square it stands on.
FOOT_Y = 0.5 + 0.3 * math.cos(math.radians(34.0)) / FRAME
SIT = 0.12
# The room's twelve identity colours on a night ground (apps/web/src/ui/identityRoster.ts).
ROOM = {"violet": "#9D95FF", "poppy": "#FF7A50", "teal": "#3BC7B4", "magenta": "#E06B9E", "ochre": "#E0A93E",
        "cobalt": "#6E93E8", "moss": "#90B45E", "rust": "#D97862", "plum": "#B278C6", "cyan": "#4FBCCE",
        "coral": "#F4917F", "slate": "#8C99BA"}

MINI = ["#DASH", "FORCE", "ANGEL", "SOUND", "TREE#"]      # the repo's 5 by 5 starter
FULL = ["MESA#SPACE#GLOW", "AURA#GLEAM#NEON", "ECHO#EAMES#LOOM", "ION#ORBS#ELM#NO",
        "###GALAXY#ORBIT", "EAME#OWL#NEBULA", "AIR#STAR#COMET#", "UP#MOON#GLEE#MU",
        "#LUNAR#ARIA#GEM", "COSMOS#SUN#LUNA", "GLIDE#METEOR###", "AH#ARC#OPAL#SEA",
        "MESA#AURAL#GLOW", "AURA#MESAS#NEON", "ECHO#PANEL#LOOM"]  # the repo's demo 15 by 15

rgb = post.hex_rgb


def ease_out(x): x = min(1, max(0, x)); return 1 - (1 - x) ** 3
def ease_in(x): x = min(1, max(0, x)); return x ** 3
def ease_io(x):
    x = min(1, max(0, x))
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def bump(x, over, up):
    if x <= 0 or x >= over: return 0.0
    return ease_out(x / up) if x < up else 1 - ease_io((x - up) / (over - up))


# ---- sprites ----

def arr(im):
    return np.asarray(im.convert("RGBA")).astype(np.float32) / 255


_fit = {}


def fit(key, a, w, h):
    """A sprite at w by h pixels, resized on premultiplied alpha, cached by key."""
    k = (key, w, h)
    if k not in _fit:
        if len(_fit) > 4000: _fit.clear()
        im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").convert("RGBa")
        _fit[k] = arr(im.resize((max(1, w), max(1, h)), Image.LANCZOS).convert("RGBA"))
    return _fit[k]


def over(canvas, s, x0, y0, opacity=1.0):
    """s (straight alpha) laid over the canvas with its top left at x0, y0."""
    H, W = canvas.shape[:2]; h, w = s.shape[:2]
    x0, y0 = int(round(x0)), int(round(y0))
    ax, ay, bx, by = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if ax >= bx or ay >= by or opacity <= 0: return
    p = s[ay - y0:by - y0, ax - x0:bx - x0]
    a = p[..., 3:4] * opacity
    canvas[ay:by, ax:bx] = canvas[ay:by, ax:bx] * (1 - a) + p[..., :3] * a


class Type:
    def __init__(self, fonts):
        self.fonts = fonts; self.cache = {}

    def font(self, face, px):
        k = (face, int(round(px)))
        if k not in self.cache:
            self.cache[k] = ImageFont.truetype(f"{self.fonts}/{face}.ttf", k[1])
        return self.cache[k]

    def text(self, s, face, px, colour, spacing=0.0):
        """A line of text as a sprite, and its baseline's row in it."""
        f = self.font(face, px)
        asc, desc = f.getmetrics()
        w = int(f.getlength(s) + spacing * px * len(s)) + 4
        im = Image.new("L", (w, asc + desc + 4), 0)
        d = ImageDraw.Draw(im)
        if spacing:
            x = 2.0
            for ch in s:
                d.text((x, 2), ch, font=f, fill=255); x += f.getlength(ch) + spacing * px
        else:
            d.text((2, 2), s, font=f, fill=255)
        a = np.asarray(im).astype(np.float32) / 255
        out = np.empty(a.shape + (4,), np.float32); out[..., :3] = rgb(colour); out[..., 3] = a
        return out, asc + 2


# ---- the stage ----

class Stage:
    def __init__(self, grid, W, H, form, stills, kiln, fonts, ss=2):
        self.grid = grid; self.rows, self.cols = len(grid), len(grid[0])
        self.ss = ss; self.W, self.H = W * ss, H * ss; self.form = form
        self.type = Type(fonts); self.stills_dir = stills
        tv = form == "tv"
        self.u = u = min(self.W / 120, self.H / 66) if tv else min(self.W / 40, self.H / 70)
        l, t, b = (4 * u, 3 * u, 17 * u) if tv else (2 * u, 6 * u, 26 * u)
        aw, ah = self.W - 2 * l, self.H - t - b
        self.sq = sq = min(aw / self.cols, ah / self.rows)
        self.bx = l + (aw - sq * self.cols) / 2; self.by = t + (ah - sq * self.rows) / 2
        self.band_top = self.H - ((2.5 + 13.5) * u if tv else (5 + 19) * u)
        self.title_px = (4.4 if tv else 4.8) * u; self.deed_px = (2.2 if tv else 2.4) * u
        self.tag_px = (3.6 if tv else 3.2) * u
        self.kiln = {n: arr(Image.open(f"{kiln}/{n}.webp")) for n in ("bisque", "shade", "sheen", "shadow")}
        self.figs = {}; self.glazes = {}; self.tiles_glazed = {}
        self.numbers = self._numbers()
        self.base = self._board()

    def _numbers(self):
        g, n, out = self.grid, 0, {}
        for r in range(self.rows):
            for c in range(self.cols):
                if g[r][c] == "#": continue
                if c == 0 or g[r][c - 1] == "#" or r == 0 or g[r - 1][c] == "#":
                    n += 1; out[r * self.cols + c] = n
        return out

    def _board(self, wash=None):
        """The finished board, undimmed: the reveal's own rectangles and letters. `wash` gives each
        square its writer's colour at 0.45, as the board has it at rest."""
        im = Image.new("RGB", (self.W, self.H), GROUND); d = ImageDraw.Draw(im)
        sq, bx, by = self.sq, self.bx, self.by
        f = self.type.font("SchibstedGrotesk-500-normal", 0.6 * sq)
        fn = self.type.font("SchibstedGrotesk-600-normal", 0.27 * sq)
        sw = max(1, round(0.017 * sq))
        for r in range(self.rows):
            for c in range(self.cols):
                x, y = bx + c * sq, by + r * sq
                ch = self.grid[r][c]
                box = [round(x), round(y), round(x + sq), round(y + sq)]
                if ch == "#":
                    d.rectangle(box, fill=BLOCK); continue
                d.rectangle(box, fill=CELL, outline=STROKE, width=sw)
                if wash and r * self.cols + c in wash:
                    mix = rgb(CELL) * 0.55 + rgb(wash[r * self.cols + c]) * 0.45
                    d.rectangle([box[0] + sw, box[1] + sw, box[2] - sw, box[3] - sw], fill=tuple(int(v * 255) for v in mix))
                n = self.numbers.get(r * self.cols + c)
                if n and sq >= 40 * self.ss: d.text((x + 0.06 * sq, y + 0.28 * sq), str(n), font=fn, fill=MUTED, anchor="ls")
                d.text((x + 0.5 * sq, y + 0.89 * sq), ch, font=f, fill=LETTER, anchor="ms")
        e = 0.015 * sq
        d.rectangle([round(bx - e), round(by - e), round(bx + self.cols * sq + e), round(by + self.rows * sq + e)],
                    outline=STROKE, width=max(1, round(0.05 * sq)))
        return np.asarray(im).astype(np.float32) / 255

    def xy(self, cell):
        return cell % self.cols, cell // self.cols

    # -- porcelain --

    def tile_glazed(self, colours):
        """The kiln's tile glazed, as Porcelain.tsx lays it: the colour clipped to the tile, the
        shading over it at 0.75, the satin over that. Two or more colours lie in equal bands."""
        key = tuple(colours)
        if key not in self.tiles_glazed:
            n = self.kiln["bisque"].shape[0]; px = n / FRAME
            m = Image.new("L", (n * 4, n * 4), 0)
            lo, hi = (FRAME / 2 - HALF) * px * 4, (FRAME / 2 + HALF) * px * 4
            ImageDraw.Draw(m).rounded_rectangle([lo, lo, hi, hi], radius=RC * px * 4, fill=255)
            clip = np.asarray(m.resize((n, n), Image.LANCZOS)).astype(np.float32)[..., None] / 255
            yy, xx = np.mgrid[0:n, 0:n]
            band = np.clip(((xx + yy) / px - (FRAME - 2 * HALF)) / (4 * HALF) * len(colours), 0, len(colours) - 1e-3).astype(int)
            fill = np.array([rgb(c) for c in colours], np.float32)[band]
            sh = self.kiln["shade"][..., 3:4] * 0.75; se = self.kiln["sheen"][..., 3:4]
            g = fill * (1 - sh); g = g * (1 - se) + se
            out = self.kiln["bisque"].copy()
            out[..., :3] = out[..., :3] * (1 - clip) + g * clip
            self.tiles_glazed[key] = out
        return self.tiles_glazed[key]

    def tile(self, canvas, cell, lift, glaze, colours, opacity, oy, letter=True):
        if opacity <= 0: return
        x, y = self.xy(cell); sq = self.sq
        s = 1 + GROW * lift
        cx = self.bx + (x + 0.5 + LEAN[0] * lift) * sq; cy = self.by + (y + 0.5 + LEAN[1] * lift) * sq + oy
        px = int(round(FRAME * s * sq))
        over(canvas, fit("tile", self.kiln["bisque"], px, px), cx - px / 2, cy - px / 2, opacity)
        if glaze > 0 and colours:
            over(canvas, fit(("tileg", tuple(colours)), self.tile_glazed(colours), px, px), cx - px / 2, cy - px / 2, opacity * glaze)
        if not letter: return
        ch = self.grid[y][x]
        g, base = self.type.text(ch, "SchibstedGrotesk-600-normal", 0.6 * sq * s, TILE_INK)
        over(canvas, g, cx - g.shape[1] / 2, cy + 0.29 * sq * s - base, opacity)

    def tile_shadow(self, canvas, cell, lift, opacity, oy):
        if lift <= 0 or opacity <= 0: return
        x, y = self.xy(cell); sq = self.sq
        off = CAST * (lift - 1)
        px = int(round(FRAME * sq))
        over(canvas, fit("tshadow", self.kiln["shadow"], px, px),
             self.bx + (x + 0.5 + off) * sq - px / 2, self.by + (y + 0.5 + off) * sq - px / 2 + oy, opacity * lift)

    def stills(self, animal, look="none"):
        k = (animal, look)
        if k not in self.figs:
            self.figs[k] = {n: arr(Image.open(f"{self.stills_dir}/{animal}/{look}/{n}.webp"))
                            for n in ("bisque", "mask", "shade", "sheen", "shadow")}
        return self.figs[k]

    def figure_sprite(self, animal, look, colours, glaze, wipe, deeps=None):
        """The figure's still for now: bisque, or glazed so far, in one colour or several in bands.
        `wipe` runs the glaze down it."""
        st = self.stills(animal, look)
        if not colours or glaze <= 0: return ("fig", animal, look), st["bisque"]
        k = (animal, look, tuple(colours), round(glaze, 2), None if wipe is None else round(wipe, 2), deeps and tuple(deeps))
        if k not in self.glazes:
            if len(self.glazes) > 200: self.glazes.clear()
            w = None
            if wipe is not None:
                a = st["mask"][..., 3]; rows = np.nonzero(a.max(1) > 0.05)[0]
                top, span = rows[0], rows[-1] - rows[0]
                soft = 0.22 * span
                y = np.arange(a.shape[0], dtype=np.float32)[:, None]
                w = np.clip((wipe * (span + soft) - (y - top)) / soft, 0, 1) * np.ones_like(a)
                w = w * w * (3 - 2 * w)
            self.glazes[k] = post.glazed(st, list(colours), glaze, w, deeps).astype(np.float32)
        return ("figg",) + k, self.glazes[k]

    @contextlib.contextmanager
    def place(self, cx, cy, sq):
        """For a while, square 0 is a square of side `sq` centred at cx, cy: somewhere off the board."""
        keep = (self.bx, self.by, self.sq, self.cols)
        self.bx, self.by, self.sq, self.cols = cx - sq / 2, cy - sq / 2, sq, 1
        try: yield
        finally: self.bx, self.by, self.sq, self.cols = keep

    def figure(self, canvas, animal, cell, lift=0.0, colours=None, glaze=0.0, wipe=None, look="dot",
               opacity=1.0, sx=1.0, sy=1.0, sink=0.0, frame=None, shadow=1.0, oy=0.0, scale=1.0, sit=SIT, deeps=None):
        """A figure standing on a square whose tile is `lift` up. `sx`, `sy` stretch it about its
        foot; `sink` (0 to 1) holds it down inside the square, cut at the square's face; `frame` is
        a rendered still to show in place of the bisque (a thrown frame). `scale` and `sit` set its
        size and how low in the square its foot is: at rest it is smaller and lower, so it stays
        inside its square."""
        x, y = self.xy(cell); sq = self.sq
        s = (1 + GROW * lift) * scale
        fx = self.bx + (x + 0.5 + LEAN[0] * lift) * sq
        fy = self.by + (y + 0.5 + LEAN[1] * lift + sit * (1 + GROW * lift)) * sq + oy
        st = self.stills(animal, look)
        if shadow > 0:
            px = int(round(FRAME * s * sq))
            over(canvas, fit(("fshadow", animal), st["shadow"], px, px), fx - px / 2, fy - px / 2, 0.6 * shadow * opacity)
        key, sprite = (("frame", id(frame)), frame) if frame is not None else self.figure_sprite(animal, look, colours, glaze, wipe, deeps)
        w = int(round(FRAME * s * sq * sx)); h = int(round(FRAME * s * sq * sy))
        img = fit(key, sprite, w, h)
        top = fy - FOOT_Y * h
        if sink > 0:
            # Held down inside the square: slid down its own height, and cut where the square's face is.
            a = st["mask"][..., 3]; rows = np.nonzero(a.max(1) > 0.05)[0]
            tall = (FOOT_Y * a.shape[0] - rows[0]) / a.shape[0] * h
            top += sink * tall
            cut = int(round(fy + 0.3 * s * sq - top))
            img = img[:max(0, cut)]
        over(canvas, img, fx - w / 2, top, opacity)

    # -- the frame --

    def veil(self, canvas, veils, oy):
        """The board stepped back: each square under the ground's colour, by its own amount."""
        g = rgb(GROUND).astype(np.float32); sq = self.sq
        for cell, v in veils.items():
            if v <= 0: continue
            x, y = self.xy(cell)
            x0, x1 = int(round(self.bx + x * sq)), int(round(self.bx + (x + 1) * sq))
            y0, y1 = int(round(self.by + y * sq + oy)), int(round(self.by + (y + 1) * sq + oy))
            canvas[y0:y1, x0:x1] = canvas[y0:y1, x0:x1] * (1 - v) + g * v

    def board(self, oy=0.0):
        c = self.base.copy()
        if oy:
            k = int(round(oy)); c = np.roll(c, k, axis=0); c[:max(0, k)] = rgb(GROUND)
        return c

    def out(self, canvas):
        im = Image.fromarray((np.clip(canvas, 0, 1) * 255 + 0.5).astype(np.uint8))
        return im.resize((self.W // self.ss, self.H // self.ss), Image.LANCZOS) if self.ss > 1 else im


# ---- who is in the room, in these pictures ----

PEOPLE = [("Ana", "poppy"), ("Ben", "teal"), ("Cy", "ochre"), ("Dee", "violet")]   # placeholder names
SIX = ["poppy", "teal", "ochre", "violet", "magenta", "cobalt"]
ORDER = figures.ORDER


def wears(animal, i=0, variant=0):
    """What a figure wears at its name in these pictures: one person's glaze, two or more people's
    in bands, the whole room's in bands, or nothing (it stays bisque). `variant` picks a second
    example of the same class."""
    kind = figures.FIGURES[animal]["wears"]
    names = list(ROOM)
    if kind == "one":
        return [ROOM[names[(i + 5 * variant + (2 if variant else 0)) % len(names)]]]
    if kind == "shared":
        n = (3 if animal == "pelican" else 2) + (variant if animal == "pelican" else 0)
        return [ROOM[SIX[(i + j + 2 * variant) % 6]] for j in range(n)]
    if kind == "room":
        return [ROOM[c] for c in (SIX if variant else SIX[:4])]
    return None


# ---- stills ----

def stand_row(st_dir, kiln, fonts, animal, finishes, sq, density=2, look="dot", gap=0.25, top=0.75):
    """One figure in each finish, each on a dark square of the dimmed board, at `sq` px a square."""
    n = len(finishes)
    S = Stage([" " * n], int(sq * (n + 2 * gap)), int(sq * (1 + top + 0.2)), "tv", st_dir, kiln, fonts, ss=density)
    S.sq = sq * density; S.bx = gap * S.sq; S.by = top * S.sq; S.numbers = {}; S.base = S._board()
    c = S.board(); S.veil(c, {i: SOCKET for i in range(n)}, 0)
    for i, colours in enumerate(finishes):
        deeps = None
        if colours == "clear": colours, deeps = [post.CLEAR[0]], [post.CLEAR[1]]
        S.figure(c, animal, i, colours=colours, glaze=1 if colours else 0, look=look, deeps=deeps)
    return S.out(c)


def kinds(st_dir, kiln, fonts, out, look="dot"):
    """Every kind at a TV's square and a phone's: bisque, then two examples of what it wears."""
    for i, animal in enumerate(ORDER):
        fin = [None, wears(animal, i), wears(animal, i, 1)] if wears(animal) else [None]
        tag = "" if look == "dot" else f"-{look}"
        stand_row(st_dir, kiln, fonts, animal, fin, 60, 2, look).save(f"{out}/tv-{animal}{tag}.webp", quality=92, method=6)
        stand_row(st_dir, kiln, fonts, animal, fin, 28, 3, look).save(f"{out}/phone-{animal}{tag}.webp", quality=92, method=6)


def portrait(st_dir, kiln, fonts, out, look="dot", sq=150, per=7):
    """All 28 at their names, one picture."""
    cells = [np.asarray(stand_row(st_dir, kiln, fonts, a, [wears(a, i)], sq, 1, look, gap=0.2, top=0.55)) for i, a in enumerate(ORDER)]
    rows = [np.concatenate(cells[i:i + per], 1) for i in range(0, len(cells), per)]
    Image.fromarray(np.concatenate(rows, 0)).save(out, quality=90, method=6)


def row_of(st_dir, kiln, fonts, out, items, sq=180, look="dot"):
    """Chosen figures in chosen finishes, side by side and large."""
    cells = [np.asarray(stand_row(st_dir, kiln, fonts, a, [f], sq, 2, look, gap=0.2, top=0.6)) for a, f in items]
    Image.fromarray(np.concatenate(cells, 1)).save(out, quality=92, method=6)


def writers(grid):
    """Who wrote each square, for a board at rest: each across answer one person's, so the rest's
    wash of everyone's colours has something to show. Invented."""
    out = {}
    for r, row in enumerate(grid):
        start = 0
        for c, ch in enumerate(row):
            if ch == "#": start = c + 1; continue
            out[r * len(row) + c] = ROOM[PEOPLE[(r * 3 + start * 5) % len(PEOPLE)][1]]
    return out


def nearest_block(grid, cell, taken):
    """The free black square nearest a square: where a title's animal stands once the board rests."""
    cols = len(grid[0]); x, y = cell % cols, cell // cols
    blocks = [r * cols + c for r, row in enumerate(grid) for c, ch in enumerate(row) if ch == "#" and r * cols + c not in taken]
    return min(blocks, key=lambda b: ((b % cols - x) ** 2 + (b // cols - y) ** 2, b)) if blocks else None


def _run(r, c0, n, down=False, cols=15): return [(r + i) * cols + c0 if down else r * cols + c0 + i for i in range(n)]


# Five titles, as one night might earn them, on the repo's demo 15 by 15.
NIGHT = [
    dict(animal="hare", who=["poppy"], cells=_run(0, 5, 5) + _run(1, 9, 2, True)),
    dict(animal="dachshund", who=["teal", "ochre"], cells=_run(4, 3, 6)),
    dict(animal="tortoise", who=["violet"], cells=[12 * 15 + 8]),
    dict(animal="octopus", who=None, cells=_run(9, 0, 6)),            # the room's: its squares rest bisque
    dict(animal="snail", who=None, cells=[]),                         # the room's, and no squares
]


def rest_board(st_dir, kiln, fonts, out, sq_px, density=2, look="dot"):
    """The board at rest, as the reveal leaves it (everyone's colours washed over their squares,
    every earned square a glazed tile, flush, its letter on it), and each title's animal stood on
    the black square nearest its deed, small enough to stay inside that square. No letter is hidden."""
    n = int(round(sq_px * 16.2))
    S = Stage(FULL, n, n, "tv", st_dir, kiln, fonts, ss=density)
    S.sq = sq_px * density; S.bx = 0.6 * S.sq; S.by = 0.6 * S.sq
    S.base = S._board(writers(FULL))
    c = S.board()
    taken = set()
    for t in NIGHT:
        for cell in t["cells"]:
            S.tile(c, cell, 0, 1 if t["who"] else 0, [ROOM[w] for w in t["who"]] if t["who"] else [], 1, 0)
    for t in NIGHT:
        cols = [ROOM[w] for w in t["who"]] if t["who"] else [ROOM[w] for _, w in PEOPLE]
        at = nearest_block(FULL, t["cells"][-1] if t["cells"] else 7 * 15 + 7, taken)
        taken.add(at)
        S.figure(c, t["animal"], at, colours=cols, glaze=1, look=look, scale=0.8, sit=0.3)
    S.out(c).save(out, quality=92, method=6)


OPEN = ["HEART", "EMBER", "ABUSE", "RESIN", "TREND"]   # a 5 by 5 with no black square


def rest_shelf(st_dir, kiln, fonts, out, sq_px=96, density=2, look="dot"):
    """A board with no black squares to stand on: the animals line up on a shelf under it, each over
    the name it went to."""
    W = int(sq_px * 6.2); H = int(sq_px * 7.6)
    S = Stage(OPEN, W, H, "tv", st_dir, kiln, fonts, ss=density)
    S.sq = sq_px * density; S.bx = 0.6 * S.sq; S.by = 0.4 * S.sq
    S.base = S._board(writers(OPEN))
    c = S.board()
    for cell in _run(1, 0, 5, cols=5): S.tile(c, cell, 0, 1, [ROOM["poppy"]], 1, 0)
    S.tile(c, 4 * 5 + 4, 0, 1, [ROOM["violet"]], 1, 0)
    for cell in _run(2, 4, 2, True, cols=5): S.tile(c, cell, 0, 0, [], 1, 0)
    shelf = S.by + 6.55 * S.sq
    y0 = int(shelf); c[y0:y0 + max(2, int(0.02 * S.sq)), int(S.bx):int(S.bx + 5 * S.sq)] = rgb(STROKE)
    for i, (animal, cols, label, col) in enumerate([("hare", [ROOM["poppy"]], "Ana", ROOM["poppy"]),
                                                    ("tortoise", [ROOM["violet"]], "Dee", ROOM["violet"]),
                                                    ("octopus", [ROOM[w] for _, w in PEOPLE], "all of us", LETTER)]):
        cx = S.bx + (0.9 + 1.6 * i) * S.sq
        with S.place(cx, shelf - (0.5 + SIT) * S.sq, S.sq):
            S.figure(c, animal, 0, colours=cols, glaze=1, look=look)
        t, base = S.type.text(label, "SchibstedGrotesk-600-normal", 0.26 * S.sq, col)
        over(c, t, cx - t.shape[1] / 2, shelf + 0.42 * S.sq - base)
    S.out(c).save(out, quality=92, method=6)


def check(st_dir, truth, out, animal="hen", colour="ochre"):
    """The stills laid together in one colour, beside Cycles' own glaze of the same figure."""
    st = {n: arr(Image.open(f"{st_dir}/{animal}/none/{n}.webp")) for n in ("bisque", "mask", "shade", "sheen", "shadow")}
    cells = []
    for im in (post.glazed(st, ROOM[colour]), arr(Image.open(truth))):
        n = im.shape[0]; lo, hi = int(n * 0.14), int(n * 0.86)
        im = im[lo:hi, lo:hi]
        cells.append(rgb(GROUND) * (1 - im[..., 3:4]) + im[..., :3] * im[..., 3:4])
    Image.fromarray((np.clip(np.concatenate(cells, 1), 0, 1) * 255 + 0.5).astype(np.uint8)).save(out, quality=92, method=6)


# ---- the clip ----

# What each clip stages, on the repo's 5 by 5 starter. `who` is whose glaze: one person, two or
# more together, or None for a moment that is the whole room's.
CARDS = {
    "sprinter": dict(animal="hare", title="The sprinter", deed="For six squares in four seconds.",
                     who=[0], cells=[6, 7, 8, 9, 14, 19]),
    "closer": dict(animal="tortoise", title="The closer", who=[2], cells=[17],
                   deed="For the very last square, in 7 Across. It held out for three minutes."),
    "seesaw": dict(animal="dachshund", title="The seesaw", who=[0, 1], cells=[10, 11, 12, 13, 14],
                   deed="For 6 Across, passed back and forth four times."),
    "all-hands": dict(animal="octopus", title="All hands", who=None, cells=[15, 16, 17, 18, 19],
                      deed="Every one of us put a letter in 7 Across."),
    "slow-cooker": dict(animal="snail", title="The slow cooker", who=None, cells=[],
                        deed="We sat down four times over three days."),
}
T_TITLE, T_DEED, T_NAME, T_END = 0.2, 1.45, 3.5, 5.0
RISE_FOR = {"thrown": 0.95, "rise": 0.62}
LIFT_PACE, GLAZE_PACE = (0.12, 0.9, 0.34), (0.05, 0.3, 0.16)


def starts(n, step, most): g = 0 if n <= 1 else min(step, most / (n - 1)); return [i * g for i in range(n)]


def wrap(type_, text, face, px, colour, width):
    """Text set in lines no wider than `width`, centred, as one sprite."""
    f = type_.font(face, px); lines, line = [], ""
    for word in text.split():
        if line and f.getlength(line + " " + word) > width: lines.append(line); line = word
        else: line = (line + " " + word).strip()
    lines.append(line)
    rows = [type_.text(l, face, px, colour)[0] for l in lines]
    w = max(r.shape[1] for r in rows); lh = int(px * 1.3)
    out = np.zeros((lh * (len(rows) - 1) + rows[0].shape[0], w, 4), np.float32); out[..., :3] = rgb(colour)
    for i, r in enumerate(rows):
        x = (w - r.shape[1]) // 2
        out[i * lh:i * lh + r.shape[0], x:x + r.shape[1], 3] = r[..., 3]
    return out


def names_line(type_, people, px, sep=MUTED):
    """Names in a row, each in its person's colour, a muted dot between."""
    parts = []
    for i, (name, colour) in enumerate(people):
        if i: parts.append(type_.text(" · ", "SchibstedGrotesk-600-normal", px, sep))
        parts.append(type_.text(name, "SchibstedGrotesk-600-normal", px, colour))
    h = max(p[0].shape[0] for p in parts); w = sum(p[0].shape[1] - 4 for p in parts) + 4
    out = np.zeros((h, w, 4), np.float32); x = 0
    for s, _ in parts:
        over_rgba(out, s, x, 0); x += s.shape[1] - 4
    return out, parts[0][1]


def over_rgba(dst, s, x0, y0):
    """s laid into a transparent sprite: colour where it has any, the greater alpha."""
    h, w = s.shape[:2]
    a = s[..., 3:4]
    d = dst[y0:y0 + h, x0:x0 + w]
    d[..., :3] = np.where(a > 0, s[..., :3], d[..., :3]); d[..., 3:4] = np.maximum(d[..., 3:4], a)


def clip(st_dir, kiln, fonts, out, arrival, renders, card, form, look="dot", fps=30):
    """One title's reveal, in the reveal's order and on its curves, a little compressed: the title
    lands (Anvil), the deed's squares lift in bisque, the last of them is made into the animal, the
    beat holds, and at the name the glaze takes the squares and runs down the animal.

    A title for two glazes squares and animal in both colours, in bands. The room's own leaves its
    squares bisque, as the reveal does, and the animal alone takes everyone's colours. A title with
    no squares brings one spare tile to the caption band, beside its name, and is made from that."""
    K = CARDS[card]; animal = K["animal"]; CELLS = K["cells"]
    people = [(n, ROOM[c]) for n, c in ([PEOPLE[i] for i in K["who"]] if K["who"] else PEOPLE)]
    colours = [c for _, c in people]
    room = K["who"] is None
    W, H = (1920, 1080) if form == "tv" else (780, 1688)
    S = Stage(MINI, W, H, form, st_dir, kiln, fonts, ss=2 if form == "tv" else 1)
    u, sq = S.u, S.sq
    thrown = []
    if arrival == "thrown":
        folder = f"{renders}/{animal}/thrown"
        thrown = [arr(Image.open(f"{folder}/{f}")) for f in sorted(os.listdir(folder)) if f.endswith(".png")]
    title_big, _ = S.type.text(K["title"], "Newsreader-500-normal", S.title_px * 2.18, LETTER, -0.02)
    deed = wrap(S.type, K["deed"], "SchibstedGrotesk-400-normal", S.deed_px, MUTED, S.W - (12 if form == "tv" else 5) * u)
    w_band = title_big.shape[1] / 2.18
    big = max(1, min(9.6 / 4.4, S.W * 0.88 / w_band))
    tcx = S.W / 2; tcy = S.band_top + S.title_px * 1.05 / 2
    bcx = S.bx + S.cols * sq / 2; bcy = S.by + S.rows * sq / 2
    deed_y = S.band_top + S.title_px * 1.05 + 0.6 * u
    name, nb = names_line(S.type, people, S.tag_px if CELLS else (2.8 * u))
    if CELLS:
        on = CELLS[-1]
        pad_x, pad_y = 1.4 * u, 0.5 * u
        tw, th = int(name.shape[1] + 2 * pad_x), int(S.tag_px * 1.15 + 2 * pad_y)
        ring = max(1, round(0.22 * u))
        tag = Image.new("RGBA", (tw + 4 * ring, th + 4 * ring), (0, 0, 0, 0)); d = ImageDraw.Draw(tag)
        d.rounded_rectangle([ring, ring, tw + 3 * ring, th + 3 * ring], radius=th,
                            fill=K["who"] and len(K["who"]) == 1 and _hex(colours[0]) or LETTER)
        d.rounded_rectangle([2 * ring, 2 * ring, tw + 2 * ring, th + 2 * ring], radius=th, fill=GROUND)
        tag = arr(tag)
        over(tag[..., :3], name, 2 * ring + pad_x, 2 * ring + pad_y + S.tag_px * 0.95 - nb)
        ys = [c // S.cols for c in CELLS]; xs = [c % S.cols + 0.5 for c in CELLS]
        tag_x = S.bx + min(0.85, max(0.15, sum(xs) / len(xs) / S.cols)) * S.cols * sq
        if min(ys) < 2.5:      # the web's rule: under the squares near the top edge, else above them
            tag_y = S.by + (max(ys) + 1) * sq + 0.8 * u
        else:                  # and above an animal's head, where it stands in the top row
            tag_y = S.by + (min(ys) - (0.5 if on // S.cols == min(ys) else 0)) * sq - 0.8 * u - tag.shape[0]
    else:
        # No squares: the animal's place is in the band, left of the title, on a spare tile's square.
        on = 0
        spare = 9.5 * u
        spot = (tcx - max(w_band, deed.shape[1]) / 2 - 0.85 * spare, S.band_top + 0.42 * spare)
        tag = name; tag_x = tcx; tag_y = deed_y + deed.shape[0] + 0.3 * u

    tmp = out + ".frames"; os.makedirs(tmp, exist_ok=True)
    lift0 = starts(max(1, len(CELLS)), LIFT_PACE[0], LIFT_PACE[1]); glaze0 = starts(max(1, len(CELLS)), GLAZE_PACE[0], GLAZE_PACE[1])
    t_rise = T_DEED + lift0[-1] + 0.3
    n = int(T_END * fps); keep = {}
    for f in range(n):
        t = f / fps
        s, q = t - T_TITLE, t - T_DEED
        since_name = t - T_NAME
        # Anvil (anvil.ts): the title falls, lands, and settles into the band with the deed.
        after = s - 0.34
        drop = -0.9 if s < 0 else -0.9 * (1 - (s / 0.34) ** 2) if s < 0.34 else 0.014 * bump(after, 0.16, 0.05)
        squash = bump(after, 0.12, 0.03) if after > 0 else 0
        flinch = 0.011 * bump(after, 0.26, 0.05) * S.H if after > 0 else 0
        b = 1 - (ease_io(q / 0.55) if q >= 0 else 0)
        beat = min(1, max(0, (t - (T_NAME - 1.0)) / 1.0)) if t < T_NAME else 0
        held = 1 - 0.45 * ease_out(beat * 2.5) if 0 < beat < 1 else 1
        lead = ease_out((t + 0.6) / 0.9)
        r = (t - t_rise) / RISE_FOR[arrival]

        c = S.board(flinch)
        own = set(CELLS)
        dim = DIM * lead + (1 - DIM) * 0.15 * beat
        S.veil(c, {i: (SOCKET if (i in own and q >= 0) else dim) for i in range(S.cols * S.rows)}, flinch)
        tiles = []
        for i, cell in enumerate(CELLS):
            up = ease_out((q - lift0[i]) / LIFT_PACE[2]) if q >= 0 else 0
            g = ease_out((since_name - glaze0[i]) / GLAZE_PACE[2]) if since_name >= 0 and not room else 0
            dropped = ease_in((since_name - glaze0[i] - 0.1) / 0.18) if since_name >= 0 else 0
            tl = dict(cell=cell, lift=up * (1 - dropped), glaze=g, opacity=min(1, up * 3))
            if cell == on and r > 0:
                # This square's tile is the animal's clay: it goes as the animal comes.
                tl["opacity"] *= 1 - ease_out(r / 0.3); tl["glaze"] = 0
            tiles.append(tl)
        for tl in tiles: S.tile_shadow(c, tl["cell"], tl["lift"], tl["opacity"], flinch)
        for tl in sorted(tiles, key=lambda tl: tl["lift"]):
            S.tile(c, tl["cell"], tl["lift"], tl["glaze"], colours, tl["opacity"], flinch)

        def animal_now(oy):
            # In bisque; then the glaze runs down it at the name.
            pour = min(1, max(0, (since_name - glaze0[-1]) / 0.42)) if since_name >= 0 else 0
            kw = dict(colours=colours if pour > 0 else None, glaze=1 if pour > 0 else 0,
                      wipe=pour if 0 < pour < 1 else None, oy=oy, look=look)
            land = bump(since_name - glaze0[-1] - 0.3, 0.24, 0.06) if since_name > 0 else 0
            if arrival == "thrown" and r < 1:
                k = min(len(thrown) - 1, int(r * (len(thrown) - 1) + 0.5))
                S.figure(c, animal, on, frame=thrown[k], shadow=ease_out(r), **kw)
            elif arrival == "rise" and r < 1.8:
                # Up through the square's face, a touch too far, then down onto it.
                up = 1 - (1 - min(1, r)) ** 3
                spring = math.exp(-5 * (r - 0.55)) * math.sin((r - 0.55) * 13) if r > 0.55 else 0
                S.figure(c, animal, on, sink=max(0, 1 - up), sy=1 + 0.12 * spring, sx=1 - 0.07 * spring,
                         shadow=ease_out(r), **kw)
            else:
                S.figure(c, animal, on, sy=1 - 0.05 * land, sx=1 + 0.03 * land, **kw)

        if CELLS and r > 0: animal_now(flinch)
        # The scrim under the big title, the band's lines, the name.
        title_op = ease_out(s / 0.08) if s >= 0 else 0
        scrim = SCRIM * b * title_op
        if scrim > 0:
            c[:] = c * (1 - scrim) + rgb(GROUND).astype(np.float32) * scrim
        if not CELLS and q >= 0:
            # The spare tile comes up in the band as the deed's squares would, and is thrown.
            with S.place(spot[0], spot[1], spare):
                up = ease_out(q / LIFT_PACE[2])
                op = min(1, up * 3) * (1 - ease_out(r / 0.3) if r > 0 else 1)
                S.tile_shadow(c, 0, up, op, 0); S.tile(c, 0, up, 0, [], op, 0, letter=False)
                if r > 0: animal_now(0)
        if title_op > 0:
            k = 1 + (big - 1) * b
            w = int(w_band * k * (1 + 0.03 * squash)); h = int(title_big.shape[0] / 2.18 * k * (1 - 0.06 * squash))
            cx = tcx + (bcx - tcx) * b; cy = tcy + (bcy - tcy) * b + drop * S.H
            over(c, fit("title", title_big, w, h), cx - w / 2, cy - h / 2, title_op * held)
        d_op = ease_out(q / 0.45) * held if q >= 0 else 0
        over(c, deed, tcx - deed.shape[1] / 2, deed_y, d_op)
        n_op = ease_out(since_name / 0.32) if since_name >= 0 else 0
        if n_op > 0:
            k = 0.92 + 0.08 * n_op if CELLS else 1
            g = fit("tag", tag, int(tag.shape[1] * k), int(tag.shape[0] * k))
            over(c, g, tag_x - g.shape[1] / 2, tag_y + (flinch if CELLS else 0), n_op)
        im = S.out(c); im.save(f"{tmp}/{f:04d}.png")
        for label, at in (("1-title", T_TITLE + 0.6), ("2-rising", t_rise + RISE_FOR[arrival] * 0.45),
                          ("3-beat", T_NAME - 0.15), ("4-pour", T_NAME + glaze0[-1] + 0.2), ("5-name", T_END - 0.1)):
            if label not in keep and t >= at: keep[label] = im
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", f"{tmp}/%04d.png",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", out], check=True)
    for f in os.listdir(tmp): os.remove(f"{tmp}/{f}")
    os.rmdir(tmp)
    # The same five moments as one strip, for a page that cannot play the clip.
    w = 300
    crop = (lambda im: im.crop((int(im.size[0] * 0.25), 0, int(im.size[0] * 0.75), im.size[1]))) if form == "tv" else (lambda im: im)
    thumbs = [crop(im) for _, im in sorted(keep.items())]
    thumbs = [im.resize((w, int(im.size[1] * w / im.size[0])), Image.LANCZOS) for im in thumbs]
    film = Image.new("RGB", (sum(t.size[0] for t in thumbs) + 8 * (len(thumbs) - 1), thumbs[0].size[1]), GROUND)
    x = 0
    for th_ in thumbs: film.paste(th_, (x, 0)); x += th_.size[0] + 8
    film.save(out[:-4] + "-film.webp", quality=88, method=6)
    keep["5-name"].save(out[:-4] + "-poster.jpg", quality=88)


def _hex(c):
    return c if isinstance(c, str) else "#%02x%02x%02x" % tuple(int(round(v * 255)) for v in c)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["stills", "clip"])
    ap.add_argument("stills"); ap.add_argument("kiln"); ap.add_argument("fonts"); ap.add_argument("out")
    ap.add_argument("--arrival", default="thrown", choices=["thrown", "rise"])
    ap.add_argument("--renders", default="", help="scene.py's output folder: the thrown frames, and the check")
    ap.add_argument("--card", default="sprinter", choices=list(CARDS)); ap.add_argument("--form", default="tv")
    A = ap.parse_args()
    if A.what == "clip":
        clip(A.stills, A.kiln, A.fonts, A.out, A.arrival, A.renders, A.card, A.form)
    else:
        os.makedirs(A.out, exist_ok=True)
        a = (A.stills, A.kiln, A.fonts)
        kinds(*a, A.out)
        portrait(*a, f"{A.out}/portrait.webp")
        portrait(*a, f"{A.out}/portrait-none.webp", look="none")
        for animal in ("hare", "penguin"):          # the eyes, three ways
            i = ORDER.index(animal)
            for look in ("none", "dot", "kin"):
                stand_row(*a, animal, [None, wears(animal, i), wears(animal, i, 1)], 180, 2, look, gap=0.2, top=0.6).save(
                    f"{A.out}/eyes-{animal}-{look}.webp", quality=92, method=6)
        four = [ROOM[c] for _, c in PEOPLE]
        # What a moment of the whole room's could wear: nothing, a glaze in no one's colour, or everyone's.
        row_of(*a, f"{A.out}/room-wears.webp", [("octopus", None), ("octopus", "clear"), ("octopus", four)])
        row_of(*a, f"{A.out}/bands.webp", [("dachshund", [ROOM["poppy"], ROOM["teal"]]), ("goose", [ROOM["ochre"], ROOM["violet"]]),
                                           ("parrot", [ROOM["teal"], ROOM["magenta"]]), ("pelican", four[:3]),
                                           ("caterpillar", four), ("chicks", [ROOM[c] for c in SIX])])
        row_of(*a, f"{A.out}/fixed.webp", [("hound", None), ("hound", [ROOM["teal"]]), ("tortoise", None),
                                           ("tortoise", [ROOM["ochre"]]), ("hare", None), ("hare", [ROOM["poppy"]])])
        for sq, tag, d in ((60, "tv", 2), (28, "phone", 3)):
            rest_board(*a, f"{A.out}/rest-{tag}.webp", sq, d)
        rest_shelf(*a, f"{A.out}/rest-shelf.webp")
        if A.renders and os.path.exists(f"{A.renders}/hen/none/glazed-ochre.png"):
            check(A.stills, f"{A.renders}/hen/none/glazed-ochre.png", f"{A.out}/check.webp")
