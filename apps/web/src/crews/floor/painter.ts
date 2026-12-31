// Draws the floor: one WebGL 2 canvas and no library. What each puzzle shows is baked as numbers (bake.ts), the
// shapes are mesh.ts, how light falls is shaders.ts and what the crystal does with it is glass.ts. Given what
// is to be seen (`Scene`) it draws that and keeps nothing of it.
import type { CrewTile } from "@crossy/protocol";
import { BLOCKS, FIELD, NO_SLOT, blocksOf, fieldOf, squaresOf } from "./bake";
import type { Rgb } from "./bake";
import { FIGURE, FOOT } from "./figures";
import type { Figure } from "./figures";
import { Undersides } from "./back/undersides";
import type { UnderNow } from "./back/undersides";
import { build, floats } from "./gl";
import type { Gl, Program } from "./gl";
import { CAP, CAUSTIC, WALL, caustic } from "./glass";
import { clayOf, drawBellMark, drawTop } from "./look";
import type { FloorChair, Look } from "./look";
import {
  Eye,
  LEVEL,
  add,
  after,
  clamp,
  dot,
  matrix,
  spin,
  times,
  turn as turned,
  unit,
} from "./math";
import type { M4, Pose, V3 } from "./math";
import { THICK } from "./measures";
import {
  BELL_PRESS,
  bellButtonMesh,
  bellDomeMesh,
  bellFootMesh,
  chairMesh,
  domeMesh,
  plateMesh,
  slabMesh,
  tableMesh,
} from "./mesh";
import type { Mesh } from "./mesh";
import type { MonthLight } from "./rings";
import { chairPose } from "./seats";
import * as S from "./shaders";
import { GROUND as LOW, ICE } from "./hockey/geometry";
import { RinkPainter } from "./hockey/paint";
import type { Lights, RinkNow } from "./hockey/paint";

/** Floats a slab has of its own, texels across the squares' texture, and the most kinds of animal. */
const ROW = 28;
const WIDE = 1024;
const KINDS = 40;
/** Pixels a side of the puzzle the crystal is given to look at. */
const BOARD = 768;
/** The ground is this far under the glaze. */
const GROUND = -THICK + 0.001;

/** At rest. */
const ALL_LIT: MonthLight = { others: 1, more: 0, even: 0, ground: 1 };

/** The light, as numbers. Colours are squared: how much, and not how bright they look. */
export interface Light {
  readonly sun: V3;
  readonly sunCol: Rgb;
  readonly sky: Rgb;
  readonly earth: Rgb;
  /** Where the lamp in the crystal is, and how far it reaches. */
  readonly lamp: readonly [number, number, number, number];
  readonly lampCol: Rgb;
  /** How much a board shines by itself in the dark. */
  readonly shine: number;
}
export interface SlabNow {
  readonly pose: Pose;
  readonly size: readonly [number, number];
  readonly tile: CrewTile | null;
  readonly at: number;
  readonly settle: number;
  readonly colour: number;
  readonly alone: number;
  readonly only: number;
  readonly ringed: boolean;
  /** How much it is lit for being of the month that has the light, 0 to 1. */
  readonly ofMonth: number;
  /** How much of it is there, while it comes or goes; all of it otherwise. */
  readonly fade?: number;
  /** Light through it, and where it is brightest. */
  readonly glow?: readonly [number, number, number] | undefined;
  /**
   * Up off the floor on the crystal's foot, how it lay, and how much of its shade is there. The lamp has gone up with
   * it, so it is lit as it was there, and it is no darker for being behind what is in the hand.
   */
  readonly lay?: { readonly pose: Pose; readonly shade: number };
}
export interface FigureNow {
  readonly kind: string;
  /** Its foot, and how wide it is drawn. */
  readonly foot: V3;
  readonly wide: number;
  readonly high: number;
  readonly lean: number;
  readonly squash: number;
  readonly here: number;
  /** How much of the light there is it has. */
  readonly lit: number;
  /** How far toward the reader it is told to be, for what is before it and behind it. Half its width by itself. */
  readonly near?: number;
  /** Drawn after the crystal, so that it is not seen through that. */
  readonly isBefore?: boolean;
}
export interface GemNow {
  /** Its foot's middle. */
  readonly pose: Pose;
  /** On the floor and lit there, 1, or up in the hand, 0. */
  readonly lies: number;
  /** The slab held in it, and which side of that faces the reader. */
  readonly holds: SlabNow | null;
  /** How far that has come in the glass, 0 to 1. */
  readonly shows: number;
  /** Half the longer side of its front, in the crystal's radii, and how much of the picture of it that takes. */
  readonly front: { readonly half: number; readonly share: number } | null;
  readonly back: boolean;
  /** Half the sides of its back, in the crystal's radii. */
  readonly half: readonly [number, number];
  /** What its back has on it, or null while that is the clay alone. */
  readonly under: UnderNow | null;
  /** The light in it. */
  readonly glow: Rgb;
}
export interface Scene {
  readonly eye: Eye;
  readonly light: Light;
  readonly slabs: readonly SlabNow[];
  readonly figures: readonly FigureNow[];
  readonly table: Pose;
  /** How far it has turned. */
  readonly turned: number;
  /** How far it is from today, for the stop that marks that. */
  readonly away: number;
  /** The desk bell: how far its button is down, how it rocks, and whether there is sound. None in the page. */
  readonly bell: {
    readonly pose: Pose;
    readonly down: number;
    readonly rocks: number;
    readonly sounds: boolean;
  } | null;
  readonly gem: GemNow;
  /** One picture that all of the squares make together. */
  readonly picture: {
    readonly on: number;
    readonly kind: string;
    /** On the screen: its middle and how large. */
    readonly at: readonly [number, number, number];
  } | null;
  /** How much darker the floor is, behind a slab in the hand. */
  readonly dim: number;
  /** While one month has the light, how much of it everything has. */
  readonly month: MonthLight | null;
  /** What there is of air hockey (hockey/). */
  readonly rink: RinkNow | null;
}

export class Painter {
  private readonly gl: Gl;
  private readonly p: Record<
    | "slab"
    | "shade"
    | "solid"
    | "figure"
    | "thrown"
    | "back"
    | "copy"
    | "gem"
    | "frost",
    Program
  >;
  private readonly quad: WebGLVertexArrayObject;
  private readonly slab: {
    vao: WebGLVertexArrayObject;
    rows: WebGLBuffer;
    n: number;
  };
  private readonly shade: { vao: WebGLVertexArrayObject; rows: WebGLBuffer };
  private readonly shapes: Record<
    | "table"
    | "bellFoot"
    | "bellDome"
    | "bellButton"
    | "chair"
    | "dome"
    | "plate",
    { vao: WebGLVertexArrayObject; n: number }
  >;
  private readonly figures: WebGLTexture;
  /** The backs of puzzles in the hand. */
  readonly undersides: Undersides;
  private readonly top: WebGLTexture;
  private readonly foot: WebGLTexture;
  private footSays = "";
  private readonly bright: WebGLTexture;
  private brightFor = "";
  private readonly picture: WebGLTexture;
  private pictured = "";
  private readonly bodies = new Map<string, HTMLCanvasElement>();
  private readonly layerOf = new Map<string, number>();
  private squares: WebGLTexture | null = null;
  private field: WebGLTexture | null = null;
  private blocks: WebGLTexture | null = null;
  private laid = new Map<string, Laid>();
  /** Puzzles there is room for, and the most this chip has room for. */
  private room = 0;
  private readonly mostLayers: number;
  private rows = new Float32Array(0);
  private look: Look | null = null;
  private chairs: readonly FloorChair[] = [];
  private many: {
    fb: WebGLFramebuffer;
    one: WebGLFramebuffer;
    tex: WebGLTexture;
  } | null = null;
  private readonly boardFb: {
    many: WebGLFramebuffer;
    one: WebGLFramebuffer;
    tex: WebGLTexture;
  };
  private w = 1;
  private h = 1;
  /** Made for whoever comes to have a use for it (`readies`). */
  private rink: RinkPainter | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      depth: false,
      powerPreference: "high-performance",
    });
    if (gl === null) throw new Error("no WebGL 2");
    this.gl = gl;
    this.mostLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
    this.p = {
      slab: build(gl, S.SLAB_VS, S.SLAB_FS),
      shade: build(gl, S.SHADE_VS, S.SHADE_FS),
      solid: build(gl, S.SOLID_VS, S.SOLID_FS),
      figure: build(gl, S.FIGURE_VS, S.FIGURE_FS),
      thrown: build(gl, S.THROWN_VS, S.THROWN_FS),
      back: build(gl, S.BACK_VS, S.BACK_FS),
      copy: build(gl, S.BACK_VS, S.COPY_FS),
      gem: build(gl, S.GEM_VS, S.GEM_FS),
      frost: build(gl, S.SOLID_VS, S.FROST_FS),
    };
    const slab = slabMesh();
    this.slab = { ...over(gl, slab, [3, 3, 1], ROW), n: slab.length / 7 };
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.quad = over(gl, quad, [2], 0).vao;
    this.shade = over(gl, quad, [2], 12);
    const shape = (mesh: Mesh) => ({
      vao: over(gl, mesh, [3, 3, 1], 0).vao,
      n: mesh.length / 7,
    });
    this.shapes = {
      table: shape(tableMesh()),
      bellFoot: shape(bellFootMesh()),
      bellDome: shape(bellDomeMesh()),
      bellButton: shape(bellButtonMesh()),
      chair: shape(chairMesh()),
      dome: shape(domeMesh()),
      plate: shape(plateMesh(1)),
    };
    gl.bindVertexArray(null);
    this.figures = stack(gl, FIGURE, KINDS, gl.RGBA8);
    this.undersides = new Undersides(gl, this.quad);
    this.top = plain(gl);
    this.foot = plain(gl);
    this.bright = plain(gl);
    this.picture = plain(gl);
    // Made now, so that the first slab taken up waits for nothing.
    this.boardFb = sampled(gl, BOARD, BOARD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // What is laid, and what everything is painted with

  dress(look: Look): void {
    this.look = look;
    const { gl } = this;
    for (const { tile, layer } of this.laid.values()) this.bake(tile, layer);
    if (this.field !== null) smaller(gl, gl.TEXTURE_2D_ARRAY, this.field);
    paint(gl, this.top, drawTop(look, this.chairs));
    this.undersides.forget();
    this.tones.clear();
  }
  setTable(chairs: readonly FloorChair[]): void {
    this.chairs = chairs.slice(0, 12);
    if (this.look !== null)
      paint(this.gl, this.top, drawTop(this.look, this.chairs));
  }
  addFigure({ kind, body }: Figure): void {
    if (this.layerOf.has(kind) || this.layerOf.size >= KINDS) return;
    this.bodies.set(kind, body);
    const layer = this.layerOf.size;
    this.layerOf.set(kind, layer);
    upload(this.gl, this.figures, layer, body);
    smaller(this.gl, this.gl.TEXTURE_2D_ARRAY, this.figures);
  }
  has(kind: string): boolean {
    return this.layerOf.has(kind);
  }
  /** The puzzles whose pages have come, of `count` there will be. Those it has already keep their place. */
  lay(tiles: readonly CrewTile[], count: number): void {
    const { gl } = this;
    // Past what a graphics chip can hold, two thousand on any since 2015, the oldest are blank slabs.
    const shown = [...tiles]
      .sort((a, b) => b.number - a.number)
      .slice(0, this.mostLayers);
    this.makeRoom(Math.max(count, shown.length));
    const next = new Map<string, Laid>();
    const taken = new Set(
      shown.flatMap(({ gameId }) => this.laid.get(gameId)?.layer ?? []),
    );
    let [first, free, fresh] = [0, 0, false];
    for (const tile of shown) {
      let layer = this.laid.get(tile.gameId)?.layer;
      if (layer === undefined) {
        while (taken.has(free)) free += 1;
        layer = free;
        free += 1;
        fresh = true;
        this.bake(tile, layer);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blocks);
        put(gl, layer, BLOCKS, gl.RED, blocksOf(tile));
      }
      next.set(tile.gameId, { tile, layer, first });
      first += tile.rows * tile.cols;
    }
    this.laid = next;
    if (!fresh) return;
    smaller(gl, gl.TEXTURE_2D_ARRAY, this.field!);
    smaller(gl, gl.TEXTURE_2D_ARRAY, this.blocks!);
    this.putSquares(first);
  }
  private makeRoom(count: number): void {
    if (count <= this.room && this.field !== null) return;
    const { gl } = this;
    this.room = Math.min(
      this.mostLayers,
      Math.ceil(Math.max(1, count) / 32) * 32,
    );
    gl.deleteTexture(this.field);
    gl.deleteTexture(this.blocks);
    this.field = stack(gl, FIELD, this.room, gl.RGBA8);
    this.blocks = stack(gl, BLOCKS, this.room, gl.R8);
    this.laid.clear();
  }
  private putSquares(count: number): void {
    const { gl } = this;
    const high = Math.max(1, Math.ceil(count / WIDE));
    const all = new Uint8Array(WIDE * high * 4);
    for (const { tile, first } of this.laid.values())
      all.set(squaresOf(tile), first * 4);
    gl.deleteTexture(this.squares);
    this.squares = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.squares);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(
      ...([gl.TEXTURE_2D, 0, gl.RGBA8, WIDE, high, 0, gl.RGBA] as const),
      gl.UNSIGNED_BYTE,
      all,
    );
  }
  private bake(tile: CrewTile, layer: number): void {
    const { gl, look } = this;
    if (look === null) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.field);
    put(gl, layer, FIELD, gl.RGBA, fieldOf(tile, look.people));
  }
  /** The colour a puzzle gives light that goes through it: everybody's in it, by how much of it is theirs. */
  private readonly tones = new Map<string, V3>();
  toneOf(tile: CrewTile): V3 {
    const known = this.tones.get(tile.gameId);
    if (known !== undefined || this.look === null) return known ?? [1, 1, 1];
    const sum = [0, 0, 0];
    for (const who of tile.squares) {
      if (who === null) continue;
      const colour = this.look.people[tile.people[who]!.slot ?? NO_SLOT]!;
      for (let k = 0; k < 3; k += 1) sum[k]! += colour[k]! ** 2.4;
    }
    const most = Math.max(...sum, 1e-6);
    // Warm glass is still in it.
    const tone = sum.map(
      (v, k) => (v / most) * 0.8 + [0.24, 0.21, 0.17][k]!,
    ) as unknown as V3;
    this.tones.set(tile.gameId, tone);
    return tone;
  }

  resize(w: number, h: number, density: number): void {
    const { gl } = this;
    [this.w, this.h] = [Math.round(w * density), Math.round(h * density)];
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    if (this.many !== null) {
      gl.deleteFramebuffer(this.many.fb);
      gl.deleteFramebuffer(this.many.one);
      gl.deleteTexture(this.many.tex);
    }
    this.many = sampled(gl, this.w, this.h);
  }

  // Drawing

  /** Air hockey may be wanted: what it is drawn with is made before it is. */
  readies(): RinkPainter {
    return (this.rink ??= new RinkPainter(this.gl, this.quad));
  }
  /** The colour of the reader, whose chair is at the foot of the table. */
  private get mine(): Rgb {
    const off = ({ turn }: FloorChair): number =>
      Math.abs(Math.sin((turn - Math.PI / 2) / 2));
    const [first, ...rest] = this.chairs;
    if (first === undefined) return this.look!.people.at(-1)!;
    return this.colourOf(
      rest.reduce((best, one) => (off(one) < off(best) ? one : best), first),
    );
  }

  draw(scene: Scene): void {
    const { gl, look } = this;
    if (look === null || this.many === null || this.field === null) return;
    const { eye, gem } = scene;
    if (gem.holds !== null) {
      if (gem.back)
        this.undersides.draw(
          ...([gem.under, gem.half, gem.pose, eye, look.dark] as const),
        );
      else this.drawBoard(gem.holds, scene, gem.front?.share ?? 1);
    }
    // Under a rink's light the glass gathers none, and that is not worked out for each step on the way there.
    const { rink: now } = scene;
    if ((now?.evened ?? 0) === 0) this.lightThrough(scene.light.sun);
    const rink = now === null ? null : this.readies();
    const lights: Lights = {
      light: (at) => this.lightFor(at, scene),
      ground: (at) => this.groundFor(at, scene),
    };
    const { view } = eye;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.many.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    this.drawBack(scene);
    this.drawShades(scene, view, look);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const comes = scene.slabs.some(({ fade = 1 }) => fade < 1);
    if (comes) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    this.drawSlabs(scene.slabs, scene, view, true);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.disable(gl.CULL_FACE);
    if (rink !== null && now !== null) {
      const shades = (of: RinkNow): void => {
        gl.depthMask(false);
        this.drawRows(rink.shades(of, look), view, look);
        gl.depthMask(true);
      };
      const under = rink.under(now);
      if (under !== null) {
        shades(under);
        rink.stand(under, view, look, LOW, this.mine, lights);
      }
      if (now.isGame)
        rink.ice(now, view, look, gem.pose.at[2], this.mine, lights);
      shades(now);
    }
    this.drawSolids(scene, view, look);
    rink?.stand(now!, view, look, LOW, this.mine, lights);
    const [after_, before] = [true, false].map((is) =>
      scene.figures.filter((f) => (f.isBefore ?? false) === is),
    ) as [FigureNow[], FigureNow[]];
    this.drawFigures({ ...scene, figures: before }, view, look);
    gl.disable(gl.DEPTH_TEST);
    resolve(gl, this.many, this.w, this.h);
    // A chair that is kept for somebody is frosted glass, over what is there.
    gl.enable(gl.DEPTH_TEST);
    if (this.chairs.some(({ asked }) => asked)) {
      this.drawKept(scene, view);
      resolve(gl, this.many, this.w, this.h);
    }
    // The crystal is drawn over what it stands on, which it is given to look at.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.many.fb);
    const over = rink !== null && now?.isGame === true;
    if (over) {
      // It goes down by a goal and comes up through the ice: what is under that is not seen, and what stands before
      // the glass is.
      gl.clear(gl.DEPTH_BUFFER_BIT);
      rink.lid(now!, view, gem.pose.at[2]);
    }
    this.drawGem(gem, scene, view);
    if (over) rink.stand(now!, view, look, ICE, this.mine, lights);
    if (after_.length > 0)
      this.drawFigures({ ...scene, figures: after_ }, view, look);
    gl.disable(gl.DEPTH_TEST);
    if (over) rink.veil(now!, clayOf(look).ground[0], look.dark);
    resolve(gl, this.many, this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.BLEND);
    gl.useProgram(this.p.copy.program);
    this.bind(0, gl.TEXTURE_2D, this.many.tex);
    gl.uniform1i(this.p.copy.at["uScene"]!, 0);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private bind(
    unit_: number,
    kind: GLenum,
    texture: WebGLTexture | null,
  ): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit_);
    this.gl.bindTexture(kind, texture);
  }

  private drawBack(scene: Scene): void {
    const { gl } = this;
    const { program, at } = this.p.back;
    gl.useProgram(program);
    this.groundFor(at, scene);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** The ground, for a program that paints it. */
  private groundFor(
    at: Program["at"],
    { eye, light, dim, gem, month }: Scene,
  ): void {
    const { gl } = this;
    const look = this.look!;
    gl.uniform2f(at["uSee"]!, eye.w, eye.h);
    const mid = eye.see([0, 0, 0]);
    gl.uniform2f(at["uMid"]!, mid.x, mid.y);
    gl.uniform1f(at["uReach"]!, Math.max(eye.w, eye.h) * 0.66);
    // Colours are squared where they are lit.
    const behind = (1 - dim * 0.35) * Math.sqrt(month?.ground ?? 1);
    const [own, far] = clayOf(look).ground;
    gl.uniform3fv(at["uGround"]!, floats(times(own, behind)));
    gl.uniform3fv(at["uFar"]!, floats(times(far, behind)));
    gl.uniform3fv(at["uEyeAt"]!, floats(eye.at));
    gl.uniform3fv(at["uEyeX"]!, floats(eye.x));
    gl.uniform3fv(at["uEyeY"]!, floats(eye.y));
    gl.uniform3fv(at["uEyeZ"]!, floats(eye.z));
    gl.uniform1f(at["uFar_"]!, eye.f);
    gl.uniform3fv(
      at["uAmb"]!,
      floats(add(light.sky, light.sunCol, light.sun[2])),
    );
    gl.uniform1f(at["uSunShare"]!, look.dark ? 0.2 : 0.62);
    gl.uniform4fv(at["uLampAt"]!, floats(light.lamp));
    gl.uniform3fv(at["uLampOn"]!, floats(light.lampCol));
    gl.uniform4f(
      at["uGemAt"]!,
      ...[gem.pose.at[0], gem.pose.at[1], gem.pose.k, gem.lies],
    );
    this.bind(6, gl.TEXTURE_2D, this.bright);
    gl.uniform1i(at["uCaustic"]!, 6);
  }

  private drawShades(
    { slabs, table, bell, rink }: Scene,
    view: M4,
    look: Look,
  ): void {
    const rows: number[] = [];
    for (const { pose: at, size, fade = 1, lay } of slabs) {
      const pose = lay?.pose ?? at;
      const there = lay?.shade ?? fade;
      const high = clamp(1 - pose.at[2] * 1.6, 0, 1) * there;
      // Its shade comes and goes soft.
      const soft = 0.045 + (lay === undefined ? 0 : 0.2 * (1 - there));
      // Slabs only ever turn about what stands up out of the floor, so the turn is the last part of it.
      rows.push(
        ...[pose.at[0] + 0.02, pose.at[1] - 0.035, GROUND],
        ...[2 * Math.atan2(pose.q[2], pose.q[3]), soft],
        ...[(look.dark ? 0.7 : 0.42) * high, 0.06, 0, ...size, 0, 0],
      );
    }
    const wide = table.k * 1.24;
    rows.push(...[table.at[0], table.at[1], GROUND + 0.001, 0]);
    const under = (look.dark ? 0.6 : 0.3) * (1 - (rink?.iced ?? 0));
    rows.push(...[0.08, under, 9, 0, wide, wide, 0, 0]);
    if (bell !== null) {
      const { at, k } = bell.pose;
      // Away from the sun a little, and close all round.
      for (const [by, soft, dark, size] of [
        [0.05, 0.14, 0.34, 2.04],
        [0.3, 0.3, 0.26, 1.7],
      ] as const)
        rows.push(
          ...[at[0] + by * k, at[1] - by * 0.7 * k, GROUND + 0.001, 0],
          ...[soft * k, look.dark ? dark * 1.5 : dark, 9, 0],
          ...[size * k, size * k, 0, 0],
        );
    }
    this.drawRows(rows, view, look);
  }
  private drawRows(rows: readonly number[], view: M4, look: Look): void {
    if (rows.length === 0) return;
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const { program, at } = this.p.shade;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    gl.uniform3fv(at["uShade"]!, look.shade);
    gl.bindVertexArray(this.shade.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shade.rows);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rows.length / 12);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }

  /** The light, for a program that lights. */
  private lightFor(at: Program["at"], scene: Scene, plainly = false): void {
    const { gl } = this;
    const { light, table, gem, eye } = scene;
    gl.uniform3fv(at["uEye"] ?? null, floats(eye.at));
    gl.uniform3fv(at["uSun"] ?? null, floats(light.sun));
    gl.uniform3fv(at["uSunCol"] ?? null, floats(light.sunCol));
    gl.uniform3fv(at["uSky"] ?? null, floats(light.sky));
    gl.uniform3fv(at["uEarth"] ?? null, floats(light.earth));
    gl.uniform4fv(at["uLamp"] ?? null, floats(light.lamp));
    gl.uniform3fv(at["uLampCol"] ?? null, floats(light.lampCol));
    gl.uniform1f(at["uDark"] ?? null, this.look!.dark ? 1 : 0);
    const ground = scene.month?.ground ?? 1;
    gl.uniform1f(at["uDim"] ?? null, 1 - (1 - scene.dim) * ground);
    gl.uniform1f(at["uEven"] ?? null, scene.rink?.evened ?? 0);
    gl.uniform1f(at["uIced"] ?? null, scene.rink?.iced ?? 0);
    const high = table.at[2] + table.k * 0.54;
    gl.uniform4f(
      at["uTable"] ?? null,
      ...[table.at[0], table.at[1], high],
      // Down in the ice it keeps the sun from nothing.
      plainly || high <= 0.03 ? 0 : table.k * 0.97,
    );
    gl.uniform4f(
      at["uGem"] ?? null,
      ...[gem.pose.at[0], gem.pose.at[1], gem.pose.k],
      plainly ? 0 : gem.lies,
    );
    this.bind(6, gl.TEXTURE_2D, this.bright);
    gl.uniform1i(at["uCaustic"] ?? null, 6);
  }

  private rowsOf(slabs: readonly SlabNow[]): number {
    if (this.rows.length < slabs.length * ROW)
      this.rows = new Float32Array((slabs.length + 16) * ROW);
    const to = this.rows;
    let i = 0;
    for (const s of slabs) {
      const { tile, pose, size, glow } = s;
      const laid = tile === null ? undefined : this.laid.get(tile.gameId);
      to[i] = pose.at[0];
      to[i + 1] = pose.at[1];
      to[i + 2] = pose.at[2];
      to[i + 3] = pose.k;
      to[i + 4] = pose.q[0];
      to[i + 5] = pose.q[1];
      to[i + 6] = pose.q[2];
      to[i + 7] = pose.q[3];
      to[i + 8] = s.at;
      to[i + 9] = s.settle;
      to[i + 10] = s.colour;
      to[i + 11] = Math.min(1, s.alone) + (s.ringed ? 2 : 0);
      to[i + 12] = laid?.layer ?? -1;
      to[i + 13] = laid?.first ?? 0;
      to[i + 14] = tile?.cols ?? 1;
      to[i + 15] = tile?.rows ?? 1;
      to[i + 16] = tile?.order.length ?? 0;
      to[i + 17] = s.ofMonth;
      to[i + 18] = s.only;
      to[i + 19] = s.lay === undefined ? 1 : 0;
      to[i + 20] = glow?.[0] ?? 0;
      to[i + 21] = glow?.[1] ?? 0;
      to[i + 22] = glow?.[2] ?? 0;
      to[i + 23] = s.fade ?? 1;
      to[i + 24] = size[0];
      to[i + 25] = size[1];
      to[i + 26] = s.lay?.pose.at[0] ?? 0;
      to[i + 27] = s.lay?.pose.at[1] ?? 0;
      i += ROW;
    }
    return slabs.length;
  }
  private drawSlabs(
    slabs: readonly SlabNow[],
    scene: Scene,
    view: M4,
    lit: boolean,
  ): void {
    const { gl } = this;
    const look = this.look!;
    const n = this.rowsOf(slabs);
    if (n === 0) return;
    const { program, at } = this.p.slab;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    this.lightFor(at, scene, !lit);
    gl.uniform1f(at["uShine"]!, scene.light.shine);
    const { others, more, even, ground } = scene.month ?? ALL_LIT;
    gl.uniform4f(at["uMonth"]!, others / ground, more / ground, even, ground);
    gl.uniform3fv(at["uPeople"]!, look.people.flat());
    const { paper, block, bare } = clayOf(look);
    for (const [name, colour] of [
      ["uPaper", paper],
      ["uBlock", block],
      ["uClay", bare],
      ["uRing", look.ring],
    ] as const)
      gl.uniform3fv(at[name]!, floats(colour));
    this.bind(0, gl.TEXTURE_2D, this.squares);
    this.bind(1, gl.TEXTURE_2D_ARRAY, this.field);
    this.bind(2, gl.TEXTURE_2D_ARRAY, this.blocks);
    ["uSquares", "uField", "uBlocks"].forEach((name, i) =>
      gl.uniform1i(at[name]!, i),
    );
    const { picture } = scene;
    const shows = picture !== null && lit ? picture.on : 0;
    if (
      picture !== null &&
      this.pictured !== picture.kind &&
      this.bodies.has(picture.kind)
    ) {
      paint(gl, this.picture, this.bodies.get(picture.kind)!);
      this.pictured = picture.kind;
    }
    this.bind(5, gl.TEXTURE_2D, this.picture);
    gl.uniform1i(at["uPicture"]!, 5);
    gl.uniform1f(at["uPic"]!, shows);
    gl.uniformMatrix4fv(at["uPicView"]!, false, view);
    if (picture !== null) {
      const { w, h } = scene.eye;
      const [x, y, size] = picture.at;
      gl.uniform4f(
        at["uPicAt"]!,
        (x / w) * 2 - 1,
        1 - (y / h) * 2,
        size / w,
        size / h,
      );
    }

    gl.bindVertexArray(this.slab.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.slab.rows);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.rows.subarray(0, n * ROW),
      gl.DYNAMIC_DRAW,
    );
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.slab.n, n);
  }

  /** The front of the slab in the crystal, square on, for the crystal to look at. */
  private drawBoard(slab: SlabNow, scene: Scene, share: number): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.boardFb.many);
    gl.viewport(0, 0, BOARD, BOARD);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const eye = new Eye();
    [eye.w, eye.h, eye.f] = [1, 1, 30 * share];
    eye.look([0, 0, 30], [0, 0, 1], [0, 1, 0]);
    const { light } = scene;
    const dark = this.look!.dark;
    const even: Scene = {
      ...scene,
      eye,
      picture: null,
      dim: 0,
      month: null,
      light: {
        ...light,
        sun: unit([-0.4, 0.5, 0.9]),
        lamp: [0, 0, 0, 0],
        shine: dark ? 0.7 : 0,
        sunCol: dark ? [0.75, 0.8, 0.95] : light.sunCol,
        sky: dark ? [0.5, 0.54, 0.66] : light.sky,
      },
    };
    gl.enable(gl.CULL_FACE);
    this.drawSlabs(
      [
        {
          ...slab,
          pose: {
            at: [0, 0, 0],
            q: LEVEL,
            k: 1 / Math.max(slab.size[0], slab.size[1]),
          },
        },
      ],
      even,
      eye.view,
      false,
    );
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    resolve(gl, { fb: this.boardFb.many, one: this.boardFb.one }, BOARD, BOARD);
  }
  private lightThrough(sun: V3): void {
    const key = sun.map((v) => v.toFixed(3)).join();
    if (key === this.brightFor) return;
    this.brightFor = key;
    const { gl } = this;
    this.bind(6, gl.TEXTURE_2D, this.bright);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(
      ...([
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        CAUSTIC,
        CAUSTIC,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
      ] as const),
      caustic(sun),
    );
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  private drawGem(gem: GemNow, scene: Scene, view: M4): void {
    const { gl } = this;
    const { program, at } = this.p.gem;
    gl.useProgram(program);
    const m = matrix(gem.pose);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    gl.uniformMatrix4fv(at["uModel"]!, false, m);
    const { q, k } = gem.pose;
    const [x, y, z] = [
      spin(q, [1, 0, 0]),
      spin(q, [0, 1, 0]),
      spin(q, [0, 0, 1]),
    ];
    // World to its own, turned and not made smaller.
    gl.uniformMatrix3fv(at["uIn"]!, false, [
      x[0],
      y[0],
      z[0],
      x[1],
      y[1],
      z[1],
      x[2],
      y[2],
      z[2],
    ]);
    gl.uniform3fv(at["uGemAt"]!, floats(gem.pose.at));
    gl.uniform1f(at["uGemK"]!, k);
    gl.uniform1f(at["uHolds"]!, gem.holds === null ? 0 : gem.shows);
    // The puzzle itself is against the foot, and not on the floor under that.
    gl.uniform1f(at["uOnFoot"]!, gem.holds === null || gem.back ? 0 : 1);
    gl.uniform1f(at["uFront"]!, gem.back ? -1 : 1);
    gl.uniform1f(
      at["uHalf"]!,
      gem.back || gem.front === null
        ? Undersides.across(gem.half)
        : gem.front.half / gem.front.share,
    );
    gl.uniform2f(at["uBall"]!, CAP.z, CAP.r);
    gl.uniform1f(at["uWall"]!, WALL);
    gl.uniform1f(at["uSeed"]!, 0.36);
    gl.uniform3fv(at["uGlow"]!, floats(gem.glow));
    this.lightFor(at, scene, true);
    this.bind(0, gl.TEXTURE_2D, this.many!.tex);
    gl.uniform1i(at["uScene"]!, 0);
    this.bind(
      1,
      gl.TEXTURE_2D,
      gem.back ? this.undersides.picture : this.boardFb.tex,
    );
    gl.uniform1i(at["uBoard"]!, 1);
    gl.bindVertexArray(this.shapes.dome.vao);
    gl.enable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, this.shapes.dome.n);
    if (gem.holds !== null && gem.back) this.drawPlate();
    gl.disable(gl.CULL_FACE);
  }

  /** The back of what the crystal holds, over all of it: it is the nearest thing to whoever has turned it. */
  private drawPlate(): void {
    const { gl } = this;
    const { vao, n } = this.shapes.plate;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    // The puzzle itself is on this side of it, for as long as that is drawn.
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, n);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }

  private drawSolids(
    { table, turned: by, bell, ...scene }: Scene,
    view: M4,
    look: Look,
  ): void {
    const { gl } = this;
    const { program, at } = this.p.solid;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    this.lightFor(at, { table, turned: by, bell, ...scene });
    this.bind(0, gl.TEXTURE_2D, this.top);
    gl.uniform1i(at["uTop"]!, 0);
    const stand = (
      shape: keyof Painter["shapes"],
      pose: Pose,
      colour: Rgb,
      kind: 0 | 1 | 2 | 3 | 4,
      gloss = kind === 2 ? 0.9 : 1,
    ): void => {
      gl.uniformMatrix4fv(at["uModel"]!, false, matrix(pose));
      gl.uniform4f(at["uColour"]!, ...colour, 1);
      gl.uniform3fv(at["uInner"]!, floats(times(colour, 0.86)));
      gl.uniform1f(at["uGloss"]!, gloss);
      gl.uniform1f(at["uKind"]!, kind);
      gl.bindVertexArray(this.shapes[shape].vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.shapes[shape].n);
    };
    const { glaze, brass } = clayOf(look);
    gl.uniform1f(at["uTurned"]!, by);
    gl.uniform1f(at["uAway"]!, clamp(scene.away * 6 - 0.4, 0, 1));
    stand("table", { ...table, q: turned([0, 0, 1], by) }, glaze, 1);
    if (bell !== null) this.standBell(bell, look, brass, stand);
    for (const chair of this.chairs)
      if (!chair.asked)
        stand(
          "chair",
          this.chairAt(chair, scene.rink, table),
          this.colourOf(chair),
          2,
        );
  }
  /** Under the ice, for as long as there is any. */
  private chairAt(chair: FloorChair, rink: RinkNow | null, table: Pose): Pose {
    const pose = chairPose(chair, this.chairs.length, {
      ...table,
      at: [table.at[0], table.at[1], 0],
    });
    const { at, k } = pose;
    return {
      ...pose,
      at: [at[0], at[1], table.k > 0 ? -k * 0.85 * (rink?.iced ?? 0) : 0],
    };
  }
  private colourOf({ slot }: FloorChair): Rgb {
    const { people } = this.look!;
    return people[slot] ?? people.at(-1)!;
  }
  /**
   * The chair of somebody who has been asked and has not come: the same chair, seat and all, in their colour as
   * frosted glass. What is behind it comes through as light and not as a picture, and its own back never does:
   * only its front is drawn, over what was there before it.
   */
  private drawKept(scene: Scene, view: M4): void {
    const { gl } = this;
    const { program, at } = this.p.frost;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    this.lightFor(at, scene);
    this.bind(0, gl.TEXTURE_2D, this.many!.tex);
    gl.uniform1i(at["uScene"]!, 0);
    gl.uniform2f(at["uSee"]!, this.w, this.h);
    const { shapes } = this;
    gl.bindVertexArray(shapes.chair.vao);
    for (const chair of this.chairs) {
      if (!chair.asked) continue;
      const pose = this.chairAt(chair, scene.rink, scene.table);
      const across = pose.k * scene.eye.see(pose.at).s * (this.w / scene.eye.w);
      gl.uniformMatrix4fv(at["uModel"]!, false, matrix(pose));
      gl.uniform3fv(at["uColour"]!, floats(this.colourOf(chair)));
      gl.uniform1f(at["uBlur"]!, Math.max(1.5, across * 0.09));
      gl.drawArrays(gl.TRIANGLES, 0, shapes.chair.n);
    }
  }

  private standBell(
    { pose, down, rocks, sounds }: NonNullable<Scene["bell"]>,
    look: Look,
    brass: Rgb,
    stand: (
      shape: "bellFoot" | "bellDome" | "bellButton",
      pose: Pose,
      colour: Rgb,
      kind: 0 | 3 | 4,
      gloss: number,
    ) => void,
  ): void {
    const { gl } = this;
    const says = `${sounds} ${look.dark}`;
    if (says !== this.footSays) {
      this.footSays = says;
      this.bind(0, gl.TEXTURE_2D, this.foot);
      paint(gl, this.foot, drawBellMark(look, sounds));
    }
    this.bind(0, gl.TEXTURE_2D, this.foot);
    const { glaze } = clayOf(look);
    stand("bellFoot", pose, glaze, 3, 0.8);
    const q = after(pose.q, turned([0, 1, 0], rocks));
    // Matt, so that the crystal is the only thing that glints.
    stand("bellDome", { ...pose, q }, brass, 4, 0.2);
    const low = add(pose.at, spin(q, [0, 0, -down * BELL_PRESS * pose.k]));
    stand("bellButton", { at: low, q, k: pose.k }, glaze, 0, 0.8);
    this.bind(0, gl.TEXTURE_2D, this.top);
  }

  /** The animals: their shadows, away from the crystal's lamp and by day from the sun too, and then themselves. */
  private drawFigures(
    { eye, light, figures, dim, rink }: Scene,
    view: M4,
    look: Look,
  ): void {
    const { gl } = this;
    const all = figures
      .filter((f) => this.layerOf.has(f.kind) && f.here > 0.02)
      .sort((a, b) => dot(a.foot, eye.z) - dot(b.foot, eye.z));
    if (all.length === 0) return;
    const lamp: V3 = [light.lamp[0], light.lamp[1], light.lamp[2]];
    const reach = light.lamp[3];
    // Under a rink's light it throws a short one, straight down.
    const own = 1 - (rink?.evened ?? 0);
    const least = rink?.isGame === true ? 1.1 : Infinity;
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    this.bind(0, gl.TEXTURE_2D_ARRAY, this.figures);
    const { program, at } = this.p.thrown;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    gl.uniform1i(at["uPicture"]!, 0);
    gl.uniform1f(at["uFootAt"]!, FOOT);
    gl.uniform3fv(at["uShade"]!, look.shade);
    gl.bindVertexArray(this.quad);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-2, -2);
    for (const f of all) {
      const to = add(lamp, f.foot, -1);
      const d = Math.hypot(...to) / reach;
      if (look.dark)
        this.throws(f, to, eye, {
          // No darker than the light there is to stand in.
          dark: 0.88 * clamp(1.2 - d * 0.95, 0, 1) * own,
          spread: 1 + 0.5 * (f.wide / Math.max(0.2, lamp[2])),
          most: Math.min(least, 4.2),
        });
      else {
        // By day the lamp's is a second, fainter one, and only close by.
        this.throws(f, to, eye, {
          dark: 0.2 * clamp(1.25 - d * 1.1, 0, 1) * own,
          spread: 1 + 0.5 * (f.wide / Math.max(0.2, lamp[2])),
          most: Math.min(least, 2.4),
        });
        const { sun } = light;
        this.throws(f, sun, eye, { dark: 0.44, spread: 1.06, most: 1.9 });
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    this.standFigures(all, { eye, light, dim }, view);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** One shadow, away from what is at `from` as seen from its foot. `most` is its length in its own widths. */
  private throws(
    f: FigureNow,
    from: V3,
    eye: Eye,
    { dark, spread, most }: { dark: number; spread: number; most: number },
  ): void {
    if (from[2] <= 0.02 || dark < 0.02) return;
    const { gl } = this;
    const { at } = this.p.thrown;
    const flat = Math.hypot(from[0], from[1]);
    const long = Math.min(
      f.wide * most,
      (flat / from[2]) * f.wide * FOOT * 0.8,
    );
    const way: V3 =
      flat < 1e-4 ? [0, 0.01, 0] : [-from[0] / flat, -from[1] / flat, 0];
    // Its left stays on the left, whichever way it falls.
    const side = -way[1] * eye.x[0] + way[0] * eye.x[1] < 0 ? -1 : 1;
    const k = Math.max(1e-4, Math.hypot(way[0], way[1]));
    gl.uniform1f(at["uLayer"]!, this.layerOf.get(f.kind)!);
    gl.uniform3fv(at["uFoot"]!, [
      f.foot[0] + way[0] * f.high * 0.6,
      f.foot[1] + way[1] * f.high * 0.6,
      f.foot[2] + 0.006,
    ]);
    gl.uniform3fv(at["uLong"]!, floats(times(way, Math.max(0.01, long))));
    gl.uniform3fv(at["uWide"]!, [
      (-way[1] / k) * f.wide * side,
      (way[0] / k) * f.wide * side,
      0,
    ]);
    gl.uniform1f(at["uSpread"]!, spread);
    gl.uniform1f(at["uDarkness"]!, dark * f.here * (1 - Math.min(0.5, f.high)));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  private standFigures(
    all: readonly FigureNow[],
    { eye, light, dim }: Pick<Scene, "eye" | "light" | "dim">,
    view: M4,
  ): void {
    const { gl } = this;
    const { program, at } = this.p.figure;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at["uView"]!, false, view);
    gl.uniform1i(at["uPicture"]!, 0);
    // What the sun and the sky do to anything that stands here.
    const facing = clamp(
      (light.sun[2] * 0.55 + dot(eye.z, light.sun) * 0.45 + 0.25) / 1.25,
      0,
      1,
    );
    const plain = add(light.sky, light.sunCol, facing);
    for (const f of all) {
      const [c, s] = [Math.cos(f.lean), Math.sin(f.lean)];
      const up = add(times(eye.x, s), eye.y, c);
      const right = add(times(eye.x, c), eye.y, -s);
      const wide = f.wide * (0.6 + 0.4 * f.here);
      const high = wide * (1 - f.squash);
      gl.uniform1f(at["uLayer"]!, this.layerOf.get(f.kind)!);
      gl.uniform3fv(at["uFoot"]!, floats(add(f.foot, [0, 0, f.high])));
      gl.uniform3fv(
        at["uX"]!,
        floats(times(right, wide * (1 + f.squash * 0.5))),
      );
      gl.uniform3fv(at["uY"]!, floats(up));
      gl.uniform2f(at["uUp2"]!, high * (FOOT - 0.5), high);
      gl.uniform3fv(at["uNear"]!, floats(times(eye.z, f.near ?? wide * 0.5)));
      gl.uniform1f(at["uAlpha"]!, Math.min(1, f.here * 1.3));
      // And the lamp, on the side of it that faces that.
      const to = add(
        [light.lamp[0], light.lamp[1], light.lamp[2]],
        add(f.foot, [0, 0, wide * 0.4]),
        -1,
      );
      const d = Math.hypot(...to) / light.lamp[3];
      const k = (1 / (1 + 5.5 * d * d)) * clamp((2.1 - d) / 1.6, 0, 1);
      const tint = add(plain, light.lampCol, k * 0.95).map((v) =>
        Math.sqrt(clamp(v, 0, 1.12) * (1 - dim) * f.lit),
      );
      gl.uniform3fv(at["uTint"]!, tint);
      const [lx, ly] = [dot(to, eye.x), dot(to, eye.y)];
      const m = Math.max(0.3, Math.hypot(lx, ly));
      gl.uniform2f(at["uFrom"]!, (lx / m) * k, (-ly / m) * k);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

interface Laid {
  readonly tile: CrewTile;
  readonly layer: number;
  /** Where its squares start among everybody's. */
  readonly first: number;
}

// WebGL

function over(
  gl: Gl,
  shape: Float32Array,
  parts: readonly number[],
  rowFloats: number,
) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
  const wide = parts.reduce((a, b) => a + b, 0) * 4;
  let offset = 0;
  parts.forEach((size, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, wide, offset);
    offset += size * 4;
  });
  const rows = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, rows);
  for (let c = 0; c < rowFloats / 4; c += 1) {
    const i = parts.length + c;
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, rowFloats * 4, c * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  return { vao, rows };
}

function stack(
  gl: Gl,
  size: number,
  layers: number,
  format: GLenum,
): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  const levels = Math.floor(Math.log2(size)) + 1;
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, size, size, layers);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, name, value);
  return texture;
}
function plain(gl: Gl): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array(4),
  );
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  return texture;
}
function put(
  gl: Gl,
  layer: number,
  size: number,
  format: GLenum,
  data: Uint8Array,
): void {
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    0,
    0,
    layer,
    size,
    size,
    1,
    format,
    gl.UNSIGNED_BYTE,
    data,
  );
}
function upload(
  gl: Gl,
  texture: WebGLTexture,
  layer: number,
  canvas: HTMLCanvasElement,
): void {
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texSubImage3D(
    ...([
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      layer,
      canvas.width,
      canvas.height,
      1,
    ] as const),
    ...([gl.RGBA, gl.UNSIGNED_BYTE, canvas] as const),
  );
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}
function paint(gl: Gl, texture: WebGLTexture, canvas: HTMLCanvasElement): void {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
}
function smaller(gl: Gl, kind: GLenum, texture: WebGLTexture): void {
  gl.bindTexture(kind, texture);
  gl.generateMipmap(kind);
}
/** Somewhere to draw with smooth edges, and a picture of what was drawn there. */
function sampled(gl: Gl, w: number, h: number, levels = false) {
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  for (const [format, where] of [
    [gl.RGBA8, gl.COLOR_ATTACHMENT0],
    [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
  ] as const) {
    const kept = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, kept);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, kept);
  }
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(
    gl.TEXTURE_2D,
    levels ? Math.floor(Math.log2(w)) + 1 : 1,
    gl.RGBA8,
    w,
    h,
  );
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    levels ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const one = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, one);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    tex,
    0,
  );
  return { fb, many: fb, one, tex };
}
function resolve(
  gl: Gl,
  { fb, one }: { fb: WebGLFramebuffer; one: WebGLFramebuffer },
  w: number,
  h: number,
): void {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, one);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
}
