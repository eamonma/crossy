#!/usr/bin/env bash
# Front row: Crosstopher made for the party TV (README.md beside this). The icon's own scene.py
# through tv.py, dark only (the TV is lights off by moonlight whatever the system theme), then
# post.py lays each render on the TV's ground and checks that its edges land on it.
#
#   BLENDER   Blender 5.3 command (default `blender`; on the render box, `flatpak run org.blender.Blender`)
#   OUT       output folder (required): OUT/raw/*.png, OUT/ARGS.txt, OUT/front-row-<phase>-<w>.webp
#   SAMPLES   Cycles samples (default 300)
#   WIDTHS    the widths to render (default "400 800": the TV's left column at 1080p, and 2x for 4K)
#   ONLY      render only names matching this pattern
#
# Requires Blender 5.3 with an OptiX GPU, and python3 with numpy and Pillow for post.py.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${OUT:?set OUT to a scratch folder}"
read -r -a blender <<<"${BLENDER:-blender}"
S=${SAMPLES:-300}
read -r -a widths <<<"${WIDTHS:-400 800}"
mkdir -p "$out/raw"

# His look: exactly the shipped icon's.
look=(rb=0.07 rc=0.17 c=0.3 a=0.66 b=0.66 roll=-4 cell_gap=0.045 cell_jit=3 seed=5
  eye_r=0.22 eye_gap=0.54 eye_x=0.1 eye_z=0.16 look=5 pupil_r=0.74 hl_r=0.3
  ink=#17161A ink_rough=0.2 sw_w=0.1 sw_w2=0.08 gold_refl=0.5 crown=0.05 soft_hi=0.1 soft_hi2=14
  sw_gap=0.1 gold_emit=0.95 pin_e=7)
# Lights off by moonlight (the icon's dark mode). Front row turns the moon and the world's diffuse
# off below (key_e=0 diff_world=0): the board is the only light, and they tinted the floor blue.
dark=(key_e=300 key_col=#A9B8FF fill_e=10 bounce_on=0 diff_world=0.06 eye_emit=1.8 env_warm=0.2
  gold_emit=1.4 pin_e=3 cell_col=#B4B8C6)
# Him alone on the TV's floor, no cells and no gold beside him. Square on, as the board's black
# squares are (turned, his depth reads as a keycap), his eyes on screen right where the board is,
# seen from a little above.
front=(cells= gold_cells= grid= wall=0 floor=1 bx=0 bz=0 key_e=0 diff_world=0
  lens=85 frame=3.0 cam_el=7 cam_az=0 aim_x=0.12 aim_z=0.05)
ground="#121118"
# A matte floor that glows just enough to land on the ground's colour where no light reaches it
# (measured: (17,16,24) against #121118's (18,17,24)), so the floor meets the TV's night unseen.
floor='{"col":"#121118","rough":0.55,"spec":0.05,"scale":12,"glow":[0.0250,0.0262,0.0205]}'

# Per phase: his expression and the board's light. The lobby is cool bone, his eyes on the board;
# the finish is gold, his eyes closed in arcs.
declare -A expr=([lobby]="look=0 look_amt=0.95" [finish]="expr=delighted")
declare -A screen=(
  [lobby]='{"x":3.0,"y":-0.6,"z":0.2,"w":2.6,"h":1.6,"e":900,"col":"#C9D2E6"}'
  [finish]='{"x":3.0,"y":-0.6,"z":0.2,"w":2.6,"h":1.6,"e":2400,"col":"#D9A43A"}')

rm -f "$out/ARGS.txt"
for phase in lobby finish; do
  for W in "${widths[@]}"; do
    # The column's slot is 25 by 30 TV units, the room's name below it.
    H=$((W * 6 / 5))
    name="front-row-$phase-$W"
    if [ -n "${ONLY:-}" ] && [[ "$name" != $ONLY ]]; then continue; fi
    read -r -a ex <<<"${expr[$phase]}"
    args=("${look[@]}" "${dark[@]}" "${front[@]}" "${ex[@]}" "ground=$ground")
    t0=$SECONDS
    SCREEN="${screen[$phase]}" FLOOR="$floor" "${blender[@]}" -b --factory-startup --python-exit-code 1 \
      -P "$here/tv.py" -- --mode dark --out "$out/raw/$name.png" --samples "$S" --w "$W" --h "$H" \
      --set "${args[@]}" >"$out/raw/$name.log" 2>&1 || {
      tail -30 "$out/raw/$name.log"
      exit 1
    }
    rm -f "$out/raw/$name.log"
    echo "$name	dark	SCREEN=${screen[$phase]}	FLOOR=$floor	--w $W --h $H --samples $S --set ${args[*]}	$((SECONDS - t0))s" >>"$out/ARGS.txt"
    echo "$name $((SECONDS - t0))s"
    python3 "$here/post.py" "$out/raw/$name.png" "$ground" "$out/$name.webp"
  done
done
