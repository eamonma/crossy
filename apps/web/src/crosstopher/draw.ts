// Paints his eyes on a canvas, from the rig's shapes and the camera's frames. Each eye is drawn in
// its own frame on the plate, so body units go straight to the page: the enamel inlay between the
// lids, its pressed-in rim, the pupil in his own ink, the catchlights; or, shut, one bone stroke.
import type { Frames } from "./camera";
import type { EyeShape, Side } from "./rig";

export interface EyeLook {
  bone: string;
  ink: string;
  /** The inlay's pressed rim: its upper left lip in shade, its lower right catching light. Null
   * on a flat face, which has no relief. */
  rim: { dark: string; light: string } | null;
}

/** Bone and ink as each plate renders them (sampled from the renders). */
export const LOOKS = {
  light: {
    bone: "#E1DCCE",
    ink: "#060305",
    rim: { dark: "rgba(70,58,30,.30)", light: "rgba(255,253,244,.85)" },
  },
  dark: {
    bone: "#EFE8DD",
    ink: "#040102",
    rim: { dark: "rgba(70,58,30,.22)", light: "rgba(255,255,250,.7)" },
  },
} as const satisfies Record<string, EyeLook>;

/** A flat face: the mark's bone, the pupil the board's own block colour. */
export function flatLook(ink: string): EyeLook {
  return { bone: "#EDEAE2", ink, rim: null };
}

/** Where the plate sits on the canvas, in canvas pixels: x, y, width, height. */
export type PlateRect = readonly [number, number, number, number];

export function drawEyes(
  ctx: CanvasRenderingContext2D,
  frames: Frames,
  shapes: Record<Side, EyeShape>,
  look: EyeLook,
  plate: PlateRect,
  alpha = 1,
): void {
  if (alpha <= 0.004) return;
  const [PX, PY, PW, PH] = plate;
  for (const side of ["L", "R"] as const) {
    const g = shapes[side];
    const F = frames[side];
    ctx.setTransform(
      F.ex[0] * PW,
      F.ex[1] * PH,
      F.ez[0] * PW,
      F.ez[1] * PH,
      PX + F.o[0] * PW,
      PY + F.o[1] * PH,
    );
    ctx.globalAlpha = alpha;
    if (g.inlay) {
      ctx.save();
      // The lids are two half planes, as in eye_fields: z - x * slope < zTop, z > zBot.
      ctx.beginPath();
      ctx.moveTo(-1, g.zTop - g.slope);
      ctx.lineTo(1, g.zTop + g.slope);
      ctx.lineTo(1, g.zBot);
      ctx.lineTo(-1, g.zBot);
      ctx.closePath();
      ctx.clip();
      const outline = new Path2D();
      outline.roundRect(-g.hw, -g.hh, 2 * g.hw, 2 * g.hh, Math.min(g.hw, g.hh));
      ctx.fillStyle = look.bone;
      ctx.fill(outline);
      ctx.save();
      ctx.clip(outline);
      if (look.rim) {
        const rim = ctx.createLinearGradient(-g.hw, g.hh, g.hw, -g.hh);
        rim.addColorStop(0, look.rim.dark);
        rim.addColorStop(0.42, "rgba(0,0,0,0)");
        rim.addColorStop(0.62, "rgba(255,255,255,0)");
        rim.addColorStop(1, look.rim.light);
        ctx.strokeStyle = rim;
        ctx.lineWidth = g.r * 0.085;
        ctx.stroke(outline);
      }
      ctx.fillStyle = look.ink;
      ctx.beginPath();
      ctx.arc(g.pupil.x, g.pupil.z, g.pupil.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = look.bone;
      for (const c of g.catchlights) {
        if (c.alpha <= 0.01) continue;
        ctx.globalAlpha = alpha * c.alpha;
        ctx.beginPath();
        ctx.arc(c.x, c.z, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.restore();
      ctx.restore();
    }
    const c = g.closed;
    if (c.alpha > 0.004) {
      ctx.globalAlpha = alpha * c.alpha;
      ctx.strokeStyle = look.bone;
      ctx.lineWidth = c.stroke * 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      if (c.circle === null) {
        ctx.moveTo(-c.halfWidth, c.zEnd);
        ctx.lineTo(c.halfWidth, c.zEnd);
      } else {
        const { cz, R, half } = c.circle;
        const up = Math.sign(c.sag);
        for (let i = 0; i <= 20; i++) {
          const t = -half + (2 * half * i) / 20;
          const x = R * Math.sin(t);
          const z = cz + up * R * Math.cos(t);
          if (i === 0) ctx.moveTo(x, z);
          else ctx.lineTo(x, z);
        }
      }
      ctx.stroke();
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}
