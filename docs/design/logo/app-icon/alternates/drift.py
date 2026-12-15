import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from studio import oval, render, tube, wall


def drift(s):
    if not s.DK:
        s.sc.objects["Key"].data.color = s.hcol("#DFEDFF", (1, 1, 1))
    wall(s, "#9EC5DF")
    oval(s, "Far drift", (-.96, .03, -.74), (1.52, .35, .82), "#D6E4EB", tint=.29)
    tube(s, "Wool", [(-.96, -.08, -.43), (-.87, -.38, -.46),
                     (-.43, -.50, -.53), (.26, -.43, -.46), (.49, -.11, -.37)],
         .139, "#BA1943", .16)
    tube(s, "Loose end", [(-.52, -.60, -.49), (-.62, -.62, -.74),
                          (-.94, -.61, -1.23)], .117, "#DD2850", .30)
    oval(s, "Knot", (-.55, -.59, -.48), (.17, .14, .16), "#CD204A", tint=.23)
    oval(s, "Snow", (.82, -.55, -1.25), (1.79, .31, .66), "#F0F3ED", -.14, .44)


render(drift, bz=-.04, cam_el=-8, cam_az=6)
