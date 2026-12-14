#!/usr/bin/env bash
# After render.sh, on boats (ImageMagick and cwebp): split his layer and encode the plates as WebP.
#   OUT=~/blender-work/crossy-web/out bash docs/design/crosstopher/web/post.sh
#
# His layer's alpha holds a soft far-field shadow across most of the frame, so it cannot be cropped
# to him as it is. Split it once:
#   core = his body and near shadow: alpha x M, cropped to his box (the manifest's `him`)
#   far  = the rest of his shadow, alpha x (1 - M), composited into each room, which stays one
#          static picture
# M is his box with a feather on every side that does not touch the frame.
set -euo pipefail
cd "${OUT:?set OUT to render.sh's folder}"
W=1152; H=900
X0=37; Y0=170; CW=661; CH=729          # his box on the stub plate: the stub manifest's "him"
F=21                                    # the feather, px
magick -size ${W}x$((H + 100)) xc:black -fill white \
  -draw "roundrectangle $((X0 + F)),$((Y0 + F)) $((X0 + CW - F)),$((H + 80)) 13,13" -blur 0x9 \
  -crop ${W}x${H}+0+0 +repage -alpha off -colorspace Gray -type Grayscale M.png
magick M.png -alpha off -negate -type Grayscale Mi.png
mask() { magick "$1" \( +clone -alpha extract "$2" -compose Multiply -composite \) -alpha off -compose CopyOpacity -composite "$3"; }
mkdir -p final/stub final/tile
for t in L D; do
  mask ${t}_him.png Mi.png far.png; mask ${t}_him_gone.png Mi.png far_gone.png
  magick ${t}_bg_on.png far.png -compose Over -composite final/${t}_bg_on.png
  magick ${t}_bg_bright.png far.png -compose Over -composite final/${t}_bg_bright.png
  magick ${t}_bg_gone.png far_gone.png -compose Over -composite final/${t}_bg_gone.png
  for n in him him_gone; do
    mask ${t}_$n.png M.png tmp.png
    magick tmp.png -crop ${CW}x${CH}+${X0}+${Y0} +repage final/${t}_$n.png
  done
done
cp tile_light.png tile_dark.png final/
rm -f tmp.png far.png far_gone.png
# Encode: lossy colour, lossless alpha (cwebp's default for alpha), one quality for every plate.
for f in final/*.png; do
  n=$(basename "$f" .png)
  case $n in tile_*) dir=final/tile ;; *) dir=final/stub ;; esac
  cwebp -quiet -q 82 -m 6 -sharp_yuv "$f" -o "$dir/$n.webp"
done
# Check: the two layers put back together, against nothing but themselves.
magick final/L_bg_on.png \( final/L_him.png -background none -gravity NorthWest -splice ${X0}x${Y0} \) \
  -compose Over -composite check-light.png
ls final/stub final/tile
echo "copy final/stub/*.webp and final/tile/*.webp over apps/web/src/crosstopher/plates/{stub,tile}/"
