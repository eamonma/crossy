// Draws air hockey over the floor (painter.ts): the ice, the low wall, the two mallets and the light of a goal, from what
// there is to be seen (`RinkNow`), and keeps nothing of it.
import type { Side } from "@crossy/air-hockey";
import type { Rgb } from "../bake";
import { build, floats } from "../gl";
import type { Gl, Program } from "../gl";
import { clayOf } from "../look";
import type { Look } from "../look";
import { LEVEL, clamp, matrix, mix, times } from "../math";
import type { M4, V3 } from "../math";
import { SOLID_FS, SOLID_VS } from "../shaders";
import { GAP, GROUND, ICE, POCKET, WALL } from "./geometry";
import type { Stands } from "./geometry";
import type { Heights, RinkStands } from "./game";
import { ICE_FS, ICE_VS, LID_FS, VEIL_FS, WALL_FS, WALL_VS } from "./shaders";
import {
  PAST_POST,
  WALL_PARTS,
  WALL_WIDE,
  malletMesh,
  postMesh,
  wallMesh,
} from "./shapes";

export interface MalletNow {
  readonly side: Side;
  readonly stands: Stands;
  /** How much of it is there, for what it keeps from the light. */
  readonly there: number;
}
/** What there is of air hockey: the mallets beside the table, a wall that shows itself, or the rink. */
export interface RinkNow {
  /** The game is on, or on its way. */
  readonly isGame: boolean;
  readonly stands: RinkStands;
  /** Null while there is no wall. */
  readonly heights: Heights | null;
  /** How much there is of the ice and of the wall's own height, and how far the light is the rink's. */
  readonly iced: number;
  readonly walled: number;
  readonly evened: number;
  readonly veil: number;
  readonly mallets: readonly MalletNow[];
  /** An animal is on the far mallet, which has no knob then. */
  readonly isStoodOn: boolean;
  readonly lit: { readonly side: Side; readonly much: number } | null;
}

/** What is cut into the clay, in the shade: the inside of a goal. */
const NOTCH = { day: [0.73, 0.66, 0.55], night: [0.42, 0.45, 0.55] } as const;
/** The far end's light. No animal wears anybody's colour. */
const ITS_GOAL: Rgb = [1, 0.9, 0.72];

type Shape = { readonly vao: WebGLVertexArrayObject; readonly n: number };
export interface Lights {
  /** The light, for a program that lights. */
  readonly light: (at: Program["at"]) => void;
  /** The ground, for a program that paints it. */
  readonly ground: (at: Program["at"]) => void;
}

export class RinkPainter {
  private readonly p: Record<
    "ice" | "lid" | "veil" | "wall" | "solid",
    Program
  >;
  private readonly shapes: Record<
    "mallet" | "flat" | "post" | "wall" | "gaps",
    Shape
  >;

  constructor(
    private readonly gl: Gl,
    private readonly quad: WebGLVertexArrayObject,
  ) {
    this.p = {
      ice: build(gl, ICE_VS, ICE_FS),
      lid: build(gl, ICE_VS, LID_FS),
      veil: build(gl, FLAT_VS, VEIL_FS),
      wall: build(gl, WALL_VS, WALL_FS),
      solid: build(gl, SOLID_VS, SOLID_FS),
    };
    const solid = (mesh: Float32Array): Shape => shape(gl, mesh, [3, 3, 1], 7);
    const wall = (gaps: boolean): Shape =>
      shape(gl, wallMesh(gaps), WALL_PARTS, WALL_WIDE);
    this.shapes = {
      mallet: solid(malletMesh(true)),
      flat: solid(malletMesh(false)),
      post: solid(postMesh()),
      wall: wall(false),
      gaps: wall(true),
    };
    gl.bindVertexArray(null);
  }

  /** The sheet itself, over what is under it and in the way of what is under that. */
  ice(
    now: RinkNow,
    view: M4,
    look: Look,
    glass: number,
    mine: Rgb,
    lights: Lights,
  ): void {
    const { gl } = this;
    const { program, at } = this.p.ice;
    gl.useProgram(program);
    this.place(at, now, view, glass);
    lights.light(at);
    lights.ground(at);
    const { paper, bare } = clayOf(look);
    gl.uniform3fv(at["uPaper"]!, floats(paper));
    gl.uniform3fv(at["uClay"]!, floats(bare));
    gl.uniform3fv(at["uNotch"]!, floats(look.dark ? NOTCH.night : NOTCH.day));
    const { lit } = now;
    const isMine = lit?.side === "far";
    const k = lit === null ? 0 : smooth(lit.much) * (isMine ? 1 : -1);
    // Up the screen is more, and the far goal is up there.
    gl.uniform4f(at["uScore"]!, ...(isMine ? mine : ITS_GOAL), k);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
  }
  lid(now: RinkNow, view: M4, glass: number): void {
    const { gl } = this;
    const { program, at } = this.p.lid;
    gl.useProgram(program);
    this.place(at, now, view, glass);
    gl.colorMask(false, false, false, false);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.colorMask(true, true, true, true);
  }
  private place(
    at: Program["at"],
    { stands, iced, walled }: RinkNow,
    view: M4,
    glass: number,
  ): void {
    const { gl } = this;
    const { middle, half, corner, size } = stands;
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    gl.uniform4f(at["uAt"]!, middle.x, -middle.y, size, 0);
    gl.uniform1f(at["uIce"]!, ICE);
    gl.uniform4f(
      at["uRink"]!,
      half.x / size,
      half.y / size,
      corner / size,
      iced,
    );
    gl.uniform4f(
      at["uGoal"]!,
      (half.x / size) * GAP,
      WALL.high * walled,
      POCKET,
      glass,
    );
  }

  /** Mallets that are on their way up through the ice are seen under it, as whatever else lies there is. */
  under(now: RinkNow): RinkNow | null {
    const mallets = now.mallets.filter(({ stands }) => isUnder(now, stands));
    return mallets.length === 0
      ? null
      : { ...now, mallets, isGame: false, heights: null };
  }
  /** The wall, its posts and the two mallets, as much of them as there is over `low`. */
  stand(
    now: RinkNow,
    view: M4,
    look: Look,
    low: number,
    mine: Rgb,
    { light }: Pick<Lights, "light">,
  ): void {
    const { gl } = this;
    const { glaze, brass } = clayOf(look);
    const { at, program } = this.p.solid;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    light(at);
    gl.uniform1f(at["uTurned"] ?? null, 0);
    gl.uniform1f(at["uAway"] ?? null, 0);
    const draw = (
      { vao, n }: Shape,
      where: V3,
      k: number,
      colour: Rgb,
      inner: Rgb,
      kind: 2 | 4,
      gloss: number,
    ): void => {
      gl.uniformMatrix4fv(
        at["uModel"]!,
        false,
        matrix({ at: where, q: LEVEL, k }),
      );
      gl.uniform4f(at["uColour"]!, ...colour, 1);
      gl.uniform3fv(at["uInner"]!, floats(inner));
      gl.uniform1f(at["uGloss"]!, gloss);
      gl.uniform1f(at["uKind"]!, kind);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, n);
    };
    const { stands, walled } = now;
    if (now.isGame && walled > 0) {
      const { middle, half, size } = stands;
      const goal = half.x * GAP + 0.026 * size;
      for (const x of [-goal, goal])
        for (const y of [-1, 1]) {
          const out = half.y + 0.05 * size;
          draw(
            this.shapes.post,
            [middle.x + x, -middle.y + y * out, -(1 - walled) * 0.18 * size],
            0.056 * Math.min(1, walled * 5) * size,
            brass,
            brass,
            4,
            0.8,
          );
        }
    }
    // By night the floor's light is all by the table, and what stands to be taken is of a lighter clay for that.
    const lighter = look.dark ? mix(1.42, 1, now.evened) : 1;
    for (const { side, stands: s } of now.mallets) {
      const its: Rgb = look.dark ? [0.95, 0.89, 0.78] : [0.17, 0.165, 0.18];
      const isFlat = side === "far" && now.isStoodOn;
      draw(
        isFlat ? this.shapes.flat : this.shapes.mallet,
        [s.x, -s.y, s.z],
        s.size,
        times(glaze, lighter),
        times(side === "near" ? mine : its, lighter),
        2,
        1,
      );
    }
    if (now.heights !== null)
      this.wall(now.heights, now, view, glaze, low, light);
  }
  private wall(
    { wall, gaps }: Heights,
    { stands }: RinkNow,
    view: M4,
    glaze: Rgb,
    low: number,
    light: Lights["light"],
  ): void {
    const { gl } = this;
    const { program, at } = this.p.wall;
    const { middle, half, corner, size } = stands;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    light(at);
    gl.uniform4f(at["uAt"]!, middle.x, -middle.y, size, 0);
    const goal = half.x * GAP + PAST_POST * size;
    gl.uniform4f(at["uHalf"]!, half.x, half.y, corner, goal);
    gl.uniform1f(at["uHigh"]!, WALL.high);
    gl.uniform1f(at["uLow"]!, low);
    gl.uniform4f(at["uColour"]!, ...glaze, 1);
    gl.uniform3fv(at["uInner"] ?? null, floats(glaze));
    gl.uniform1f(at["uGloss"]!, 1);
    gl.uniform1f(at["uKind"]!, 0);
    for (const [one, high] of [
      [this.shapes.wall, wall],
      [this.shapes.gaps, gaps],
    ] as const) {
      if (!high.some((v) => v > 0.002)) continue;
      gl.uniform1fv(at["uHeights"]!, high);
      gl.bindVertexArray(one.vao);
      gl.drawArrays(gl.TRIANGLES, 0, one.n);
    }
  }

  /** What each mallet keeps from what it stands on, less the higher it is over that: rows for the floor's shades. */
  shades(now: RinkNow, look: Look): number[] {
    const { mallets, isGame } = now;
    return mallets.flatMap(({ stands, there }) => {
      if (isUnder(now, stands)) return [];
      const { x, y, z, size } = stands;
      const up = Math.max(0, z - ICE);
      const dark = Math.max(0, 1 - up / size) * there;
      if (dark <= 0.01) return [];
      const on = isGame ? ICE : z > -0.03 ? 0 : GROUND;
      return (
        [
          [0.05, 0.18, 0.36],
          [0.24, 0.36, look.dark ? 0.16 : 0.26],
        ] as const
      ).flatMap(([by, soft, much]) => [
        ...[x + by * size, -y - by * 0.8 * size, on + 0.003, 0],
        ...[soft * size, much * dark, 9, 0],
        ...[size * 2.02, size * 2.02, 0, 0],
      ]);
    });
  }

  veil(now: RinkNow, ground: Rgb, dark: boolean): void {
    if (now.veil <= 0) return;
    const { gl } = this;
    const { program, at } = this.p.veil;
    gl.useProgram(program);
    gl.uniform4f(
      at["uVeil"]!,
      ...(times(ground, dark ? 0.55 : 1) as [number, number, number]),
      now.veil,
    );
    gl.enable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
  }
}

const isUnder = ({ isGame }: RinkNow, { z }: Stands): boolean =>
  isGame && z < ICE - 0.001;
const smooth = (much: number): number => clamp(much * 1.6, 0, 1);
const FLAT_VS = `#version 300 es
layout(location=0) in vec2 aPos; void main(){ gl_Position=vec4(aPos,0.,1.); }`;

function shape(
  gl: Gl,
  mesh: Float32Array,
  parts: readonly number[],
  wide: number,
): Shape {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  let offset = 0;
  parts.forEach((size, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, wide * 4, offset);
    offset += size * 4;
  });
  return { vao, n: mesh.length / wide };
}
