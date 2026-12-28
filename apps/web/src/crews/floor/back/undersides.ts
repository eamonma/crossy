// Puts the back of the puzzle in the hand where the crystal looks at it, lit as the hand has turned it. It keeps the
// last few that were baked, on the graphics chip and nowhere else.
import { NUMBERS } from "@crossy/long-player";
import type { Baked } from "@crossy/long-player";
import { build, floats } from "../gl";
import type { Gl, Program } from "../gl";
import { add, dot, spin, times, unit } from "../math";
import type { Eye, Pose, V3 } from "../math";
import { UNDER_FS, UNDER_VS } from "./shader";

/** Pixels a side of what the crystal looks at, how many sizes of it there are, and how many backs are kept. */
const BOARD = 1024;
const SIZES = 4;
const KEEPS = 3;
/** How much of it the longer side of a puzzle takes: nearly all, and room for a smooth edge. */
const SHARE = 0.98;

/** The back of a puzzle: which it is, and how far it has come up on the clay, 0 to 1. */
export interface UnderNow {
  readonly key: string;
  readonly there: number;
}
interface Kept {
  readonly shape: WebGLTexture;
  readonly coat: WebGLTexture;
  readonly pin: Baked["pin"];
}
const { light: LIGHT, colours: COLOURS } = NUMBERS;
const triple = (v: readonly number[]): V3 => [v[0]!, v[1]!, v[2]!];
const hex = (h: string): V3 =>
  triple([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

export class Undersides {
  private readonly program: Program;
  private readonly fb: WebGLFramebuffer;
  /** What the crystal is given to look at. */
  readonly picture: WebGLTexture;
  /** The last used is the last. */
  private readonly kept = new Map<string, Kept>();

  constructor(
    private readonly gl: Gl,
    private readonly quad: WebGLVertexArrayObject,
  ) {
    this.program = build(gl, UNDER_VS, UNDER_FS);
    this.picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.texStorage2D(gl.TEXTURE_2D, SIZES, gl.RGBA8, BOARD, BOARD);
    this.smooth(gl.LINEAR_MIPMAP_LINEAR);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(
      ...([gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D] as const),
      ...([this.picture, 0] as const),
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  private smooth(smaller: GLenum): void {
    const { gl } = this;
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, smaller],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, name, value);
  }

  has(key: string): boolean {
    return this.kept.has(key);
  }
  keep(key: string, { wide, tall, shape, coat, pin }: Baked): void {
    this.drop(key);
    this.kept.set(key, {
      shape: this.put(wide, tall, shape),
      coat: this.put(wide, tall, coat),
      pin,
    });
    const [oldest] = this.kept.keys();
    if (this.kept.size > KEEPS && oldest !== undefined) this.drop(oldest);
  }
  /** They were made in other colours. */
  forget(): void {
    for (const key of [...this.kept.keys()]) this.drop(key);
  }
  private drop(key: string): void {
    const kept = this.kept.get(key);
    if (kept === undefined) return;
    this.gl.deleteTexture(kept.shape);
    this.gl.deleteTexture(kept.coat);
    this.kept.delete(key);
  }
  private put(wide: number, tall: number, bytes: Uint8Array): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, wide, tall);
    gl.texSubImage2D(
      ...([gl.TEXTURE_2D, 0, 0, 0, wide, tall, gl.RGBA] as const),
      ...([gl.UNSIGNED_BYTE, bytes] as const),
    );
    this.smooth(gl.LINEAR);
    return texture;
  }

  /** Half of the whole picture, when half the sides of the puzzle in it are these. */
  static across(half: readonly [number, number]): number {
    return Math.max(...half) / SHARE;
  }

  /** `half` is half its sides as it lies on the crystal's foot, and `pose` how the crystal has that. */
  draw(
    now: UnderNow | null,
    half: readonly [number, number],
    { q }: Pose,
    eye: Eye,
    dark: boolean,
  ): void {
    const { gl } = this;
    const { program, at } = this.program;
    const kept = now === null ? undefined : this.kept.get(now.key);
    if (kept !== undefined) {
      this.kept.delete(now!.key);
      this.kept.set(now!.key, kept);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, BOARD, BOARD);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    // The puzzle's own right, up and out, as whoever looks at its back has them.
    const own = [
      spin(q, [-1, 0, 0]),
      spin(q, [0, 1, 0]),
      spin(q, [0, 0, -1]),
    ] as const;
    const asIt = (v: V3): readonly number[] => own.map((axis) => dot(axis, v));
    const asReader = (v: readonly number[]): V3 => {
      const [x, y, z] = unit(triple(v));
      return add(add(times(eye.x, x), eye.y, y), eye.z, z);
    };
    const { day, night } = LIGHT;
    const lit = dark ? night : day;
    for (const [name, value] of [
      ["uSun", asIt(asReader(LIGHT.sun))],
      ["uKey", asIt(asReader(LIGHT.key))],
      ["uBar", asIt(asReader(LIGHT.bar))],
      ["uView", asIt(eye.z)],
      ["uUp", asIt([0, 0, 1])],
      ["uSunCol", lit.sun],
      ["uSky", lit.sky],
      ["uEarth", lit.earth],
      ["uClay", hex((dark ? COLOURS.night : COLOURS.day).clay)],
      ["uPin", kept?.pin ?? [0, 0, 0]],
    ] as const)
      gl.uniform3fv(at[name]!, floats(value));
    const most = Math.max(...half);
    const [w, h] = [half[0] / most, half[1] / most];
    gl.uniform2f(at["uSize"]!, w, h);
    gl.uniform2f(at["uShare"]!, w * SHARE, h * SHARE);
    gl.uniform1f(at["uThere"]!, kept === undefined ? 0 : now!.there);
    gl.uniform1f(at["uDark"]!, dark ? 1 : 0);
    for (const [i, name] of (["uShape", "uCoat"] as const).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, kept?.[i === 0 ? "shape" : "coat"] ?? null);
      gl.uniform1i(at[name]!, i);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
