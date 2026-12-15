"""previews.py ICONS.xcassets PREVIEWS.xcassets

The app icon selector's pictures. iOS will not hand an app its own icon sets as images, so every
AppIcon*.appiconset in ICONS (the default and each alternate) gets a small image set in PREVIEWS:
Preview-<set name> (Preview-AppIcon, Preview-AppIcon-Orbit), its light and dark 1024 px renders
downsampled to PX (540, a 180 pt tile at 3x), dark as the dark appearance so the selector shows what
the home screen would. The app's AppIconChoice derives the same name. Image sets with no appiconset
behind them are removed.
"""
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

PX = 540
icons, previews = Path(sys.argv[1]), Path(sys.argv[2])
previews.mkdir(parents=True, exist_ok=True)
if not (previews / "Contents.json").exists():
    (previews / "Contents.json").write_text(json.dumps({"info": {"author": "xcode", "version": 1}}, indent=2) + "\n")

made = set()
for icon in sorted(icons.glob("AppIcon*.appiconset")):
    dst = previews / f"Preview-{icon.name.removesuffix('.appiconset')}.imageset"
    dst.mkdir(exist_ok=True)
    images = []
    for mode in ("light", "dark"):
        with Image.open(icon / f"{mode}.png") as im:
            im.convert("RGB").resize((PX, PX), Image.LANCZOS).save(dst / f"{mode}.png", optimize=True)
        entry = {"filename": f"{mode}.png", "idiom": "universal"}
        if mode == "dark":
            entry["appearances"] = [{"appearance": "luminosity", "value": "dark"}]
        images.append(entry)
    (dst / "Contents.json").write_text(
        json.dumps({"images": images, "info": {"author": "xcode", "version": 1}}, indent=2) + "\n")
    made.add(dst.name)
    print(dst)

for stale in previews.glob("Preview-AppIcon*.imageset"):
    if stale.name not in made:
        shutil.rmtree(stale)
