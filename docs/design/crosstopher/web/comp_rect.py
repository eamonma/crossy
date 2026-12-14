"""comp_rect.py RAW.png OUT.png GROUND_HEX: lay a render (straight alpha over a shadow catcher) on the ground
colour in linear light. The repo's comp.py assumes a square frame; this is the same maths for any aspect
(share-card.sh does the same inline)."""
import sys
import numpy as np
from PIL import Image
raw, out, g = sys.argv[1:4]
rgb = np.array([int(g.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)], float) / 255
tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
fg = np.asarray(Image.open(raw).convert("RGBA")).astype(float) / 255
comp = tolin(fg[..., :3]) * fg[..., 3:] + tolin(rgb) * (1 - fg[..., 3:])
Image.fromarray((tosrgb(np.clip(comp, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(out)
