#!/usr/bin/env python3
"""post.py OUT DEST PLATES: render.sh's raw renders in, the web's Scene set out.

  DEST/{crop}-{theme}-{state}-{width}.webp    the stills the pages ship (state: on, gone), one per
                                              srcset width, opaque, laid on the theme's grout
  DEST/manifest.json                          every still, each crop's camera, pose and size, every
                                              render's exact scene.py args, and the colour of the
                                              wide plate's top edge per theme (the page's
                                              theme-color on a phone)
  PLATES/scene-{crop}/                        the eyes=0 renders as a plate set in the live
                                              component's format (apps/web/src/crosstopher; its
                                              README in docs/design/crosstopher/web/): him baked
                                              into the room, so the canvas draws only his eyes.
                                              {L,D}_plate.webp, {L,D}_gone.webp, manifest.json

A render is straight alpha over a shadow catcher; it is laid on its ground in linear light, the
same maths as the icon's comp.py. Needs python3 with numpy and Pillow (the render box has both).
"""
import json
import os
import sys

import numpy as np
from PIL import Image

OUT, DEST, PLATES = sys.argv[1], sys.argv[2], sys.argv[3]
RAW = os.path.join(OUT, "raw")
GROUND = {"light": "#D6D2C8", "dark": "#0B0A10"}
WIDTHS = {"tall": (1000, 1400, 2000), "wide": (1024, 1536, 2048)}
# Where each crop sits when the page's box is another shape (CSS object-position fractions): him
# whole, the gold running off the far edge. SceneShell.tsx uses the same.
ALIGN = {"tall": [0.4, 0.5], "wide": [0.3, 0.5]}
ABOUT = {
    "tall": "The Scene beside the page: him large, the gold a full-height column at the right edge.",
    "wide": "The Scene across a phone's top: him, the gold cell beside him, bone all round.",
}
QUALITY = 84

tolin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
tosrgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)


def hexrgb(h):
    return np.array([int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)], float) / 255


def comp(path, ground):
    fg = np.asarray(Image.open(path).convert("RGBA")).astype(float) / 255
    out = tolin(fg[..., :3]) * fg[..., 3:] + tolin(hexrgb(ground)) * (1 - fg[..., 3:])
    return Image.fromarray((tosrgb(np.clip(out, 0, 1)) * 255 + 0.5).astype(np.uint8))


def parse_args(line):
    """One ARGS.txt line: name, mode, the scene.py command line, seconds."""
    name, mode, cmd, _secs = line.rstrip("\n").split("\t")
    head, sets = cmd.split(" --set ", 1)
    flags = head.split()
    size = {"w": int(flags[flags.index("--w") + 1]), "h": int(flags[flags.index("--h") + 1])}
    samples = int(flags[flags.index("--samples") + 1])
    kv = {}
    for tok in sets.split(" "):
        if "=" in tok:
            k, v = tok.split("=", 1)
            kv[k] = v  # later keys win, as in scene.py
    return name, {"mode": mode, "size": size, "samples": samples, "set": kv}


def nums(kv, keys):
    return {k: float(kv[k]) for k in keys if k in kv}


def main():
    os.makedirs(DEST, exist_ok=True)
    renders = dict(parse_args(l) for l in open(os.path.join(OUT, "ARGS.txt")) if l.strip())
    manifest = {"crops": {}, "themeColor": {}, "renders": renders}
    sets = {}
    for name, r in sorted(renders.items()):
        crop, theme, state = name.split("-", 2)
        src = os.path.join(RAW, name + ".png")
        camera = nums(r["set"], ("lens", "frame", "cam_el", "cam_az", "aim_x", "aim_y", "aim_z"))
        pose = nums(r["set"], ("bx", "bz", "roll"))
        c = manifest["crops"].setdefault(crop, {"size": r["size"], "camera": camera, "pose": pose, "stills": {}})
        im = comp(src, GROUND[theme])
        if state in ("on", "gone"):
            files = []
            for w in WIDTHS[crop]:
                h = round(im.height * w / im.width)
                f = f"{crop}-{theme}-{state}-{w}.webp"
                im.resize((w, h), Image.LANCZOS).save(os.path.join(DEST, f), quality=QUALITY, method=6)
                files.append({"file": f, "w": w, "h": h, "bytes": os.path.getsize(os.path.join(DEST, f))})
            c["stills"][f"{theme}-{state}"] = files
            if crop == "wide" and state == "on":
                top = np.asarray(im.convert("RGB"))[: max(1, im.height // 40)].reshape(-1, 3).mean(0)
                manifest["themeColor"][theme] = "#%02X%02X%02X" % tuple(int(round(x)) for x in top)
        else:
            # The plate set: the live component's manifest format, one folder per crop.
            set_name = f"scene-{crop}"
            folder = os.path.join(PLATES, set_name)
            os.makedirs(folder, exist_ok=True)
            prefix = "L" if theme == "light" else "D"
            f = f"{prefix}_{'plate' if state == 'plate' else 'gone'}.webp"
            im.save(os.path.join(folder, f), quality=QUALITY, method=6)
            s = sets.setdefault(set_name, {
                "name": set_name,
                "about": ABOUT[crop] + " Him baked in with eyes=0; the canvas draws only his eyes.",
                "size": [r["size"]["w"], r["size"]["h"]],
                "camera": camera,
                "pose": pose,
                "eyes": nums(r["set"], ("eye_x", "eye_z", "eye_gap")),
                "align": ALIGN[crop],
                "files": {},
            })
            key = "plate" if state == "plate" else "gone"
            s["files"].setdefault(theme, {})[key] = f
    with open(os.path.join(DEST, "manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2, sort_keys=True)
        fh.write("\n")
    for set_name, s in sets.items():
        with open(os.path.join(PLATES, set_name, "manifest.json"), "w") as fh:
            json.dump(s, fh, indent=2)
            fh.write("\n")
    print(json.dumps(manifest["themeColor"]), sorted(sets))


if __name__ == "__main__":
    main()
