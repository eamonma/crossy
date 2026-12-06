"""android.py CELLS.png FG_RAW.png HOLD_RAW.png BACKGROUND.png RES_DIR
The Android adaptive layers from android.sh's renders, downsampled into RES_DIR/mipmap-<density>/.

CELLS is the grid without him or the wall, so its alpha is the cells and the grout gaps are clear. FG_RAW is
him with the whole grid as a shadow catcher: his colour, and his shadow as black at partial alpha. HOLD_RAW
is him with the grid held out, used only for his exact alpha. BACKGROUND is the background render already
laid on the grout (comp.py).

The shadow is FG_RAW's alpha outside him. Two places carry no clean shadow and are filled from the bone cells
around them: the grout gaps and rolled cell edges, where the catcher divides two tiny lights and prints thin
lines across the grid, and the area under him, which no render sees but parallax uncovers at his edges."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

cells, fg_raw, hold_raw, background, res = sys.argv[1:6]
f = np.asarray(Image.open(fg_raw).convert("RGBA")).astype(float) / 255
ha = np.asarray(Image.open(hold_raw).convert("RGBA"))[..., 3].astype(float) / 255
ba = np.asarray(Image.open(cells).convert("RGBA"))[..., 3].astype(float) / 255
W = f.shape[0]


def blur(x, s):
    # a float Gaussian (sigma s px) by FFT, zero outside the canvas (the normalized convolution below divides
    # that back out)
    p = int(min(3 * s, W)); n = W + 2 * p
    k = np.fft.fftfreq(n)
    g = np.exp(-2 * (np.pi * s * k) ** 2)
    y = np.fft.ifft2(np.fft.fft2(np.pad(x, p)) * g[:, None] * g[None, :]).real
    return y[p:p + W, p:p + W]


fa = f[..., 3]
shadow = np.clip((fa - ha) / np.maximum(1 - ha, 1e-4), 0, 1)
# trusted: on a cell's face, clear of its rolled edge, and clear of him
cell = np.asarray(Image.fromarray(((ba > 0.995) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9))) > 0
ok = cell & (ha < 0.004)
# fill the rest by normalized convolution, the finest scale with support wins
fill = np.zeros_like(shadow); have = np.zeros_like(shadow)
for r in (W / 108, W / 36, W / 12, W / 4):
    wgt = blur(ok.astype(float), r); val = blur(shadow * ok, r) / np.maximum(wgt, 1e-6)
    take = (have == 0) & (wgt > 0.05)
    fill = np.where(take, val, fill); have = np.where(take, 1, have)
shadow = np.where(ok, shadow, fill)


def rank(x, k, op):  # a k x k grey max or min filter
    v = np.lib.stride_tricks.sliding_window_view
    x = op(v(np.pad(x, ((k // 2,) * 2, (0, 0)), mode="edge"), k, axis=0), axis=-1)
    return op(v(np.pad(x, ((0, 0), (k // 2,) * 2), mode="edge"), k, axis=1), axis=-1)


# where two cells nearly touch there is no gap to mask, but their rolled edges still print as faint light
# lines; a grey closing (max then min) wider than an edge fills those valleys and keeps the shadow's shape
k = int(W / 36) | 1
closed = blur(rank(rank(shadow, k, np.max), k, np.min), k / 3)  # the blur takes out the closing's steps
shadow = np.where(ha > 0.996, shadow, closed)
shadow = shadow * np.clip((shadow - 0.01) / 0.02, 0, 1)  # fade out the faint far field so the layer stays clean
a = ha + (1 - ha) * shadow
pre = np.dstack([f[..., :3] * fa[..., None], a])  # his colour premultiplied; the shadow adds none
chans = [Image.fromarray(pre[..., k].astype(np.float32), "F") for k in range(4)]
bg = Image.open(background).convert("RGB")
for dpi, px in (("mdpi", 108), ("hdpi", 162), ("xhdpi", 216), ("xxhdpi", 324), ("xxxhdpi", 432)):
    d = f"{res}/mipmap-{dpi}"
    os.makedirs(d, exist_ok=True)
    bg.resize((px, px), Image.LANCZOS).save(f"{d}/ic_launcher_background.png", optimize=True)
    r = np.dstack([np.asarray(c.resize((px, px), Image.LANCZOS)) for c in chans]).clip(0, 1)
    al = r[..., 3:]
    rgb = np.where(al > 1e-4, r[..., :3] / np.maximum(al, 1e-4), 0).clip(0, 1)
    Image.fromarray((np.dstack([rgb, al]) * 255 + 0.5).astype(np.uint8), "RGBA").save(
        f"{d}/ic_launcher_foreground.png", optimize=True)
print("wrote mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher_{background,foreground}.png ->", res)
