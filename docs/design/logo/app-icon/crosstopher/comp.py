"""comp.py RAW.png OUT.png GROUND_HEX [--glow HEX --glow_r F --glow_y F] [--flecks N --seed S --fleck_a F]
Ground for the render: the mode's token, optionally a soft pool of light behind the ball (a radial glow
that fades to the exact token at the corners), optionally the ball's reflections thrown on the wall
(soft square flecks, one of them gold), then the render (straight alpha, shadow-catcher) laid over it."""
import argparse, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument("raw"); ap.add_argument("out"); ap.add_argument("ground")
ap.add_argument("--glow", default=""); ap.add_argument("--glow_r", type=float, default=0.55)
ap.add_argument("--glow_y", type=float, default=0.5); ap.add_argument("--glow_a", type=float, default=1.0)
ap.add_argument("--flecks", type=int, default=0); ap.add_argument("--seed", type=int, default=3)
ap.add_argument("--fleck_a", type=float, default=0.5); ap.add_argument("--fleck_s", type=float, default=0.022)
ap.add_argument("--gold", default="#D9AE5E")
ap.add_argument("--bloom", type=float, default=0.0); ap.add_argument("--bloom_t", type=float, default=0.85)
ap.add_argument("--bloom_r", type=float, default=0.012); ap.add_argument("--bloom_mode", default="warm")
A = ap.parse_args()


def rgb(h):
    h = h.lstrip("#"); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float) / 255


def tolin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def tosrgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


src = Image.open(A.raw).convert("RGBA"); W = src.width
yy, xx = np.mgrid[0:W, 0:W] / W
bg = np.ones((W, W, 3)) * tolin(rgb(A.ground))
if A.glow:
    d = np.sqrt((xx - 0.5) ** 2 + (yy - A.glow_y) ** 2) / A.glow_r
    f = np.exp(-d ** 2 * 2.2)[..., None] * A.glow_a
    bg = bg * (1 - f) + tolin(rgb(A.glow)) * f
if A.flecks:
    rnd = random.Random(A.seed)
    layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    placed = 0; tries = 0
    while placed < A.flecks and tries < 5000:
        tries += 1
        x, y = rnd.uniform(0.04, 0.96), rnd.uniform(0.04, 0.96)
        r = math.hypot(x - 0.5, y - 0.53)
        if r < 0.47 or abs(x - 0.5) < 0.04 and y < 0.2: continue
        s = A.fleck_s * W * rnd.uniform(0.6, 1.2) * (0.8 + 0.6 * r)
        ang = math.atan2(y - 0.53, x - 0.5)
        L, T = s * (1 + 0.5 * r), s
        ca, sa = math.cos(ang), math.sin(ang)
        pts = [(x * W + ca * u - sa * v, y * W + sa * u + ca * v) for u, v in ((-L, -T), (L, -T), (L, T), (-L, T))]
        col = (255, 246, 228) if placed else tuple(int(255 * c) for c in rgb(A.gold))
        a = int(255 * A.fleck_a * rnd.uniform(0.5, 1.0) * (1.0 if placed else 1.6))
        d = ImageDraw.Draw(layer); d.polygon(pts, fill=(*col, min(255, a)))
        placed += 1
    layer = layer.filter(ImageFilter.GaussianBlur(W * 0.004))
    la = np.asarray(layer).astype(float) / 255
    bg = bg * (1 - la[..., 3:]) + tolin(la[..., :3]) * la[..., 3:]
fg = np.asarray(src).astype(float) / 255
out = tolin(fg[..., :3]) * fg[..., 3:] + bg * (1 - fg[..., 3:])
if A.bloom:
    # a soft halo round the brightest highlights only (the gold flash), added in linear light
    # gold only: warm, saturated and bright (white tiles have no saturation, so they never bloom)
    c = fg[..., :3]; mx = c.max(-1); mn = c.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-3)
    warm = (c[..., 0] > c[..., 2] + 0.15).astype(float)
    if A.bloom_mode == "lum":  # tinted: only the cell that clips to white (the emitting gold) blooms
        warm = np.ones_like(warm); sat = np.ones_like(sat)
    hot = (np.clip((sat - 0.35) / 0.3, 0, 1) * warm * np.clip((mx - A.bloom_t) / (1 - A.bloom_t), 0, 1))[..., None] * fg[..., 3:] * tolin(c)
    im = Image.fromarray((np.clip(hot, 0, 1) * 255).astype(np.uint8))
    b = np.asarray(im.filter(ImageFilter.GaussianBlur(W * A.bloom_r))).astype(float) / 255
    b2 = np.asarray(im.filter(ImageFilter.GaussianBlur(W * A.bloom_r * 3))).astype(float) / 255
    out = out + A.bloom * (b + 0.5 * b2)
Image.fromarray((tosrgb(out) * 255 + 0.5).astype(np.uint8)).save(A.out)
