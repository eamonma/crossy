"""The titles reveal's porcelain (Glaze). Turns tile.py's four 16-bit renders into the small stills the page composites, all on
the same 1.6-square frame centred on the tile (python3 with numpy and Pillow):

  bisque.webp   the unglazed tile, as rendered
  shade.webp    black, its alpha how far the glazed body falls below full colour: laid over a flat
                colour it multiplies by the body's shading, with no blend mode
  sheen.webp    white, its alpha the satin's light
  shadow.webp   black, its alpha the shadow

  python3 post.py RENDERS_DIR OUT_DIR [PX]
"""
import sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
px = int(sys.argv[3]) if len(sys.argv) > 3 else 256


def load(name):
    # Pillow reads a 16-bit RGBA PNG as 8 bits a channel; take whichever it gives.
    a = np.asarray(Image.open(f"{src}/{name}.png").convert("RGBA"))
    return a.astype(np.float64) / (65535.0 if a.dtype == np.uint16 else 255.0)


def save(rgba, name):
    im = Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    im.resize((px, px), Image.LANCZOS).save(f"{out}/{name}.webp", "WEBP", quality=92, method=6, alpha_quality=100)


bisque = load("bisque")
save(bisque, "bisque")

shade = load("shade")
a = shade[..., 3]
lum = 0.2126 * shade[..., 0] + 0.7152 * shade[..., 1] + 0.0722 * shade[..., 2]
# Blender writes straight alpha, so lum is the body's own shading. The flat of the face is full colour.
body = np.where(a > 1e-4, lum, 0)
n = body.shape[0]
face = body[n * 2 // 5:n * 3 // 5, n * 2 // 5:n * 3 // 5]
body = np.clip(body / np.median(face), 0, 1)
dark = np.zeros_like(shade)
dark[..., 3] = (1 - body) * a
save(dark, "shade")

sheen = load("sheen")
light = 0.2126 * sheen[..., 0] + 0.7152 * sheen[..., 1] + 0.0722 * sheen[..., 2]
white = np.ones_like(sheen)
white[..., 3] = np.clip(light, 0, 1)
save(white, "sheen")

shadow = load("shadow")
black = np.zeros_like(shadow)
black[..., 3] = shadow[..., 3]
save(black, "shadow")
print("ok", {k: float(v) for k, v in [("face_median", np.median(face)), ("sheen_max", light.max()), ("shadow_max", shadow[..., 3].max())]})
