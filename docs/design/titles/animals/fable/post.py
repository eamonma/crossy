"""Turns scene.py's renders into the stills an app composites, on scene.py's 1.6-square frame, and
holds the one rule for laying them together (python3 with numpy and Pillow):

  bisque.webp   the unglazed figure, as rendered
  mask.webp     white, its alpha where the glaze lies
  shade.webp    black, its alpha how deep the glaze runs: the body's own shading, and more where
                it pools in a hollow
  sheen.webp    white, its alpha the satin's light, and more where the glaze breaks thin on an edge
  shadow.webp   black, its alpha the figure's shadow on the board, its centre at the figure's foot

The glaze is the tile's (endgame/titles/Porcelain.tsx) with two changes a figure needs. The colour
is clipped by the mask still, since a figure is no rounded square. And the shading deepens the
colour toward a darker glaze of the same hue (DEEP) where the tile darkens it toward black: a round
figure is half in shade, and black under amber is mustard.

A title for two or more, and the room's own, glaze the figure in every colour at once: equal bands
across it, each run a little into the next (bands). That needs no still of its own.

  python3 post.py RENDERS_DIR OUT_DIR [PX]     every figure and look found under RENDERS_DIR
  python3 post.py pack RENDERS_DIR OUT_DIR     the shippable set by kind, and what it weighs
"""
import os, sys
import numpy as np
from PIL import Image

CAV_SPAN = 80.0            # scene.py's
THIN = (7.0, 24.0)         # curvature where the glaze thins to pale
POOL = (-2.0, -11.0)       # and where it pools
THIN_MOST = 0.78           # how pale the thinnest glaze is
POOL_MOST = 0.9           # how deep the deepest pool is
SATIN = 1.5                # the satin's strength
SHADE = 0.9                # how far the shading runs to the deep glaze
WHITE = np.array([1.0, 0.975, 0.94])   # the body showing through thin glaze: warm
FOOT_Y = 0.5 + 0.3 * np.cos(np.radians(34.0)) / 1.6   # where a figure's foot is in its still: scene.py's camera
DEEP = dict(l=0.5, c=1.0, h=-12.0)     # the deep glaze from a colour, in OKLCH: darker, a touch warmer


def load(path):
    a = np.asarray(Image.open(path).convert("RGBA"))
    return a.astype(np.float64) / 255.0


def lum(x):
    return 0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2]


def step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def layer(rgb, alpha):
    out = np.empty(alpha.shape + (4,))
    out[..., :3] = rgb; out[..., 3] = np.clip(alpha, 0, 1)
    return out


def stills(src, none):
    """The five stills of one look, full size. `none` is the eyeless look's folder: eyes change
    only the bisque and where the glaze lies."""
    bisque = load(f"{src}/bisque.png")
    m = load(f"{src}/mask.png")
    mask = m[..., 3] * np.clip(m[..., 0], 0, 1)
    k = (lum(load(f"{none}/cav.png")) - 0.5) * 2 * CAV_SPAN
    thin = step(*THIN, k) * THIN_MOST
    pool = (1 - step(POOL[1], POOL[0], k)) * POOL_MOST
    s = load(f"{none}/shade.png")
    body = np.where(s[..., 3] > 1e-4, lum(s), 0)
    ref = np.percentile(body[s[..., 3] > 0.95], 88)
    dark = 1 - np.clip(body / ref, 0, 1)
    dark = dark + (1 - dark) * pool
    h = load(f"{none}/sheen.png")
    light = np.clip(lum(h) * h[..., 3], 0, 1) * SATIN
    light = light + (1 - light) * thin
    shadow = load(f"{none}/shadow.png")[..., 3]
    # The shadow is rendered by the figure's camera, its foot at FOOT_Y. An app lays the shadow
    # still with its centre on the foot, so move the foot to the centre.
    n = shadow.shape[0]
    # A long shadow runs out of the frame: fade it to nothing before the edge, so no edge shows.
    yy, xx = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    shadow = shadow * (1 - step(0.62, 0.98, np.maximum(np.abs(xx), np.abs(yy))))
    up = int(round((FOOT_Y - 0.5) * n))
    shadow = np.concatenate([shadow[up:], np.zeros((up, n))], 0)
    return dict(bisque=bisque, mask=layer(1, mask), shade=layer(0, dark * mask),
                sheen=layer(1, light * mask), shadow=layer(0, shadow))


def save(rgba, path, px):
    im = Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    if im.size[0] != px:
        im = im.resize((px, px), Image.LANCZOS)
    im.save(path, "WEBP", quality=92, method=4, alpha_quality=100)


# ---- the colour rule ----

def _to_lab(rgb):
    c = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    l = 0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]
    m = 0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]
    s = 0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]
    l, m, s = np.cbrt(l), np.cbrt(m), np.cbrt(s)
    return np.array([0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                     1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                     0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s])


def _to_rgb(lab):
    l = (lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2]) ** 3
    m = (lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2]) ** 3
    s = (lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2]) ** 3
    c = np.array([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                  -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                  -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s])
    return c


def hex_rgb(h):
    return np.array([int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def deep(colour):
    """The deep glaze of a colour: CSS's oklch(from C calc(l * 0.5) c calc(h - 12)), its chroma
    drawn in until it fits sRGB as a browser does."""
    L, a, b = _to_lab(hex_rgb(colour) if isinstance(colour, str) else np.asarray(colour))
    C, H = np.hypot(a, b) * DEEP["c"], np.arctan2(b, a) + np.radians(DEEP["h"])
    L *= DEEP["l"]
    for _ in range(60):
        c = _to_rgb(np.array([L, C * np.cos(H), C * np.sin(H)]))
        if c.min() >= -1e-4 and c.max() <= 1 + 1e-4:
            break
        C *= 0.96
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def bands(mask, n, soft=0.07):
    """The glazed part of a figure cut into n equal bands, left to right, each band's weight a
    still of its own. Where two glazes meet they run into each other over `soft` of the figure's
    width, as two dips do. A title for two is two bands, the room's is one for everyone."""
    cols = np.nonzero(mask.max(0) > 0.05)[0]
    lo, hi = cols[0], cols[-1]
    t = (np.arange(mask.shape[1]) - lo) / max(1, hi - lo)
    edge = lambda at: np.clip((t - at) / soft + 0.5, 0, 1)
    return [np.broadcast_to((edge(i / n) if i else 1) - (edge((i + 1) / n) if i < n - 1 else 0), mask.shape)
            for i in range(n)]


CLEAR = ("#D3E0D4", "#7B9C8B")   # a glaze in no one's colour: a pale celadon, deeper where it pools


def glazed(st, colours, amount=1.0, wipe=None, deeps=None):
    """A figure's stills laid together, as the page lays them: the colour under the mask, the deep
    glaze under the shade, the satin over both, all over the bisque. One colour, or several in
    equal bands. `amount` is how far glazed; `wipe` an optional alpha the glaze is cut by as it runs
    down the figure; `deeps` gives a glaze its own deep colour in place of the rule's."""
    if isinstance(colours, str) or not isinstance(colours[0], (str, list, tuple, np.ndarray)):
        colours = [colours]
    cs = [hex_rgb(c) if isinstance(c, str) else np.asarray(c) for c in colours]
    ds = [hex_rgb(d) for d in deeps] if deeps else [deep(c) for c in cs]
    if len(cs) == 1:
        g = np.broadcast_to(cs[0], st["bisque"].shape[:2] + (3,)).copy()
        d = ds[0]
    else:
        w = bands(st["mask"][..., 3], len(cs))
        g = sum(wi[..., None] * c for wi, c in zip(w, cs))
        d = sum(wi[..., None] * c for wi, c in zip(w, ds))
    a = st["shade"][..., 3:4] * SHADE
    g = g * (1 - a) + d * a
    a = st["sheen"][..., 3:4]
    g = g * (1 - a) + WHITE * a
    a = st["mask"][..., 3:4] * amount
    if wipe is not None:
        a = a * wipe[..., None]
    out = st["bisque"].copy()
    out[..., :3] = out[..., :3] * (1 - a) + g * a
    return out


def pack(src, out, frames=30):
    """Every kind's shippable set, by kind: the stills at 256 and 512 px without eyes and with the
    ink dot (the shadow is the same for both), the thrown frames as one 6 by 5 sheet at 256 px, and
    a manifest. Prints what each part weighs."""
    import json
    import figures
    weigh = {}
    manifest = dict(frame=1.6, foot=[0.5, round(float(FOOT_Y), 4)],
                    thrown=dict(frames=frames, columns=6, px=256), kinds={})
    for animal, fig in figures.FIGURES.items():
        kind = fig["kind"]
        manifest["kinds"][kind] = dict(animal=animal, wears=fig["wears"], squares=fig["squares"])
        for look in ("none", "dot"):
            st = stills(f"{src}/{animal}/{look}", f"{src}/{animal}/none")
            cols = np.nonzero(st["mask"][..., 3].max(0) > 0.05)[0]
            # Where the glaze lies across the frame, as fractions: the span its bands are cut over.
            manifest["kinds"][kind]["glazed"] = [round(float(cols[0]) / st["mask"].shape[1], 4), round(float(cols[-1]) / st["mask"].shape[1], 4)]
            for px in (256, 512):
                os.makedirs(f"{out}/{kind}/{px}/{look}", exist_ok=True)
                for name, rgba in st.items():
                    path = f"{out}/{kind}/{px}/shadow.webp" if name == "shadow" else f"{out}/{kind}/{px}/{look}/{name}.webp"
                    if name == "shadow" and look != "none":
                        continue
                    save(rgba, path, px)
                    key = f"shadow {px}" if name == "shadow" else f"stills {px} {look}"
                    weigh[key] = weigh.get(key, 0) + os.path.getsize(path)
        names = sorted(f for f in os.listdir(f"{src}/{animal}/thrown") if f.endswith(".png"))
        sheet = Image.new("RGBA", (256 * 6, 256 * ((len(names) + 5) // 6)), (0, 0, 0, 0))
        for i, f in enumerate(names):
            im = Image.open(f"{src}/{animal}/thrown/{f}").convert("RGBa").resize((256, 256), Image.LANCZOS).convert("RGBA")
            sheet.paste(im, (256 * (i % 6), 256 * (i // 6)))
        sheet.save(f"{out}/{kind}/thrown.webp", "WEBP", quality=88, method=4, alpha_quality=95)
        weigh["thrown 256"] = weigh.get("thrown 256", 0) + os.path.getsize(f"{out}/{kind}/thrown.webp")
        print("packed", kind, animal, flush=True)
    json.dump(manifest, open(f"{out}/manifest.json", "w"), indent=1)
    for k in sorted(weigh):
        print(f"weight {k}: {weigh[k] / 1024:.0f} KB in all, {weigh[k] / 1024 / len(figures.FIGURES):.1f} KB a kind")


if __name__ == "__main__":
    if sys.argv[1] == "pack":
        sys.dont_write_bytecode = True
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        pack(sys.argv[2], sys.argv[3])
        sys.exit(0)
    src, out = sys.argv[1], sys.argv[2]
    px = int(sys.argv[3]) if len(sys.argv) > 3 else 256
    for animal in sorted(os.listdir(src)):
        for look in sorted(os.listdir(f"{src}/{animal}")):
            if not os.path.exists(f"{src}/{animal}/{look}/mask.png"):
                continue
            st = stills(f"{src}/{animal}/{look}", f"{src}/{animal}/none")
            os.makedirs(f"{out}/{animal}/{look}", exist_ok=True)
            for name, rgba in st.items():
                save(rgba, f"{out}/{animal}/{look}/{name}.webp", px)
            print("ok", animal, look, flush=True)
