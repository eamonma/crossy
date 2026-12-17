"""Look prototype only. Turns figures.py's 16-bit renders into the contact sheet's images (python3 with
Pillow):

  iso-*.webp, lineup-*.webp, flat-*.webp   the figures on their tiles, transparent, for either page ground
  board-<animal>-<mode>-big.webp           a 5 by 4 patch of the board at rest, 120 px a square
  board-<animal>-<mode>-tv.png             the same at 60 px a square: a TV square at 1080p
  board-<animal>-<mode>-phone.png          the same at 56 px a square, shown at 28 CSS px: a phone square

The board itself (its ground, cells and black squares) is drawn flat here, under the render, the way the
app draws its board under the porcelain stills; the render brings the tiles, the figure and the shadows.

  python3 post.py RENDERS_DIR OUT_DIR
"""
import glob, os, sys
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
COLS, ROWS, PX = 5, 4, 300
BLOCKS = [(0, 0), (4, 3)]
# Night board: the reveal prototype's own tokens (reveal.css). Light: bone cells on grout, ink blocks.
BOARD = {
    "dark": {"ground": "#121118", "cell": "#3B3C47", "block": "#0C0B10"},
    "light": {"ground": "#D6D2C8", "cell": "#F7F5F0", "block": "#17161A"},
}


def load(path):
    # Pillow reads a 16-bit RGBA PNG as 8 bits a channel, which is all a sheet needs.
    return Image.open(path).convert("RGBA")


def webp(im, path, width):
    h = round(im.height * width / im.width)
    im.resize((width, h), Image.LANCZOS).save(path, "WEBP", quality=88, method=6, alpha_quality=95)


def board(mode, size):
    c = BOARD[mode]
    im = Image.new("RGBA", size, c["ground"])
    d = ImageDraw.Draw(im)
    s = PX; inset = 0.03 * s
    for r in range(ROWS):
        for col in range(COLS):
            x0, y0 = col * s + inset, r * s + inset
            fill = c["block"] if (col, r) in BLOCKS else c["cell"]
            d.rounded_rectangle([x0, y0, x0 + s - 2 * inset, y0 + s - 2 * inset], radius=0.08 * s, fill=fill)
    return im


for path in sorted(glob.glob(f"{src}/*.png")):
    name = os.path.basename(path)[:-4]
    im = load(path)
    if name.startswith("board-"):
        mode = name.rsplit("-", 1)[1]
        full = board(mode, im.size)
        full.alpha_composite(im)
        full = full.convert("RGB")
        webp(full, f"{out}/{name}-big.webp", COLS * 120)
        full.resize((COLS * 60, ROWS * 60), Image.LANCZOS).save(f"{out}/{name}-tv.png", optimize=True)
        full.resize((COLS * 56, ROWS * 56), Image.LANCZOS).save(f"{out}/{name}-phone.png", optimize=True)
    elif name.startswith("lineup-"):
        # figures.py frames a lineup from y = -0.65 to 1.25 squares at 300 px; keep -0.62 to 0.72.
        webp(im.crop((0, 159, im.width, 561)), f"{out}/{name}.webp", 1200)
    else:
        # A single figure is framed 2 by 2 squares, y from -0.68 to 1.32, at 450 px; keep 1.6 by 1.6 squares,
        # y from -0.68 to 0.92: the tile, its shadow and the figure standing up from it.
        webp(im.crop((90, 180, 810, 900)), f"{out}/{name}.webp", 560)
    print("ok", name)
