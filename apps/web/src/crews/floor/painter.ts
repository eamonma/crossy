// The floor, drawn: one WebGL 2 canvas, and no library. It keeps what each puzzle shows in textures and
// draws the world (world.ts) as it stands when told to. It throws where there is no WebGL 2, and whoever
// made it shows the list instead (CrewFloor.tsx).
import type { CrewTile } from "@crossy/protocol";
import { BLOCKS, FIELD, blocksOf, fieldOf, fillOf, squaresOf } from "./bake";
import type { Rgb } from "./bake";
import { LEAN, focal, toScreen } from "./camera";
import type { Camera, Frame } from "./camera";
import { FIGURE, FOOT } from "./figures";
import type { Figure } from "./figures";
import {
  CHAIR,
  PICTURE,
  UNDERSIDE,
  drawChair,
  drawTop,
  drawUnderTop,
  drawUnderside,
} from "./look";
import type { FloorChair, Look, Pressed } from "./look";
import {
  FIGURE_FS,
  FIGURE_VS,
  GROUND_FS,
  GROUND_VS,
  PICTURE_FS,
  PICTURE_VS,
  SHADE_FS,
  SHADE_VS,
  SLAB_FS,
  SLAB_VS,
} from "./shaders";
import { SLAB, TABLE_HIGH, TABLE_RADIUS, THICK } from "./measures";
import type { Animal, Slab } from "./things";
import type { World } from "./world";
import type { Mask } from "@crossy/protocol";

/** Floats for one slab, and for one shadow. */
const SLAB_ROW = 24;
const SHADE_ROW = 8;
/** Squares in a row of the texture that holds them all. */
const SQUARES_WIDE = 1024;
/** Undersides kept at once: one in each hand, one held up, and one on its way down. */
const UNDERSIDES = 4;
/** The most kinds of animal there is room for. There are 28. */
const KINDS = 40;
/** Chairs, then the top, then what is under it. */
const CHAIRS = 12;

/** White glaze by moonlight. */
const MOONLIT: Rgb = [0.83, 0.88, 0.99];

type Gl = WebGL2RenderingContext;
interface Program {
  readonly program: WebGLProgram;
  readonly at: Readonly<Record<string, WebGLUniformLocation>>;
}
interface Laid {
  readonly tile: CrewTile;
  readonly layer: number;
  readonly first: number;
}

export interface Table {
  readonly chairs: readonly FloorChair[];
  /** The puzzle that is on. */
  readonly mask: Mask | null;
}

export class Painter {
  private readonly gl: Gl;
  private readonly programs: Record<
    "slab" | "shade" | "picture" | "figure" | "ground",
    Program
  >;
  private readonly quad: WebGLVertexArrayObject;
  private readonly slabs: { vao: WebGLVertexArrayObject; rows: WebGLBuffer };
  private readonly shades: { vao: WebGLVertexArrayObject; rows: WebGLBuffer };
  private readonly corners: number;
  private readonly undersides: WebGLTexture;
  private readonly pictures: WebGLTexture;
  /** Each kind's porcelain, and its shadow in the layer after. */
  private readonly figures: WebGLTexture;
  private readonly layerOf = new Map<string, number>();
  private readonly underOf = new Map<Slab, number>();
  private squares: WebGLTexture | null = null;
  private field: WebGLTexture | null = null;
  private blocks: WebGLTexture | null = null;
  /** Layers there is room for. */
  private room = 0;
  private laid = new Map<string, Laid>();
  private rows = new Float32Array(0);
  private look: Look | null = null;
  private table: Table = { chairs: [], mask: null };
  private readonly mostLayers: number;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (gl === null) throw new Error("no WebGL 2");
    this.gl = gl;
    this.mostLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
    this.programs = {
      slab: build(gl, SLAB_VS, SLAB_FS),
      shade: build(gl, SHADE_VS, SHADE_FS),
      picture: build(gl, PICTURE_VS, PICTURE_FS),
      figure: build(gl, FIGURE_VS, FIGURE_FS),
      ground: build(gl, GROUND_VS, GROUND_FS),
    };
    const mesh = slabMesh();
    this.corners = mesh.length / 7;
    this.slabs = rowsOver(gl, mesh, [3, 3, 1], SLAB_ROW);
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.shades = rowsOver(gl, quad, [2], SHADE_ROW);
    this.quad = rowsOver(gl, quad, [2], 0).vao;
    gl.bindVertexArray(null);
    this.undersides = stack(gl, UNDERSIDE, UNDERSIDES, gl.RGBA8, true);
    this.pictures = stack(gl, PICTURE, CHAIRS + 2, gl.RGBA8, true);
    this.figures = stack(gl, FIGURE, KINDS * 2, gl.RGBA8, true);
    const { slab, picture, figure } = this.programs;
    gl.useProgram(slab.program);
    ["uSquares", "uField", "uBlocks", "uUnder"].forEach((name, i) =>
      gl.uniform1i(slab.at[name]!, i),
    );
    gl.useProgram(picture.program);
    gl.uniform1i(picture.at["uPicture"]!, 4);
    gl.useProgram(figure.program);
    gl.uniform1i(figure.at["uPicture"]!, 5);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    // The floor's `y` goes down the screen, so what faces the reader goes round the other way.
    gl.frontFace(gl.CW);
    gl.cullFace(gl.BACK);
  }

  /** Take the page's colours. Everything baked in the old ones is baked again. */
  dress(look: Look): void {
    this.look = look;
    const { gl } = this;
    for (const { tile, layer } of this.laid.values())
      this.bakeField(tile, layer);
    if (this.field !== null) smaller(gl, this.field);
    this.setTable(this.table);
    this.underOf.clear();
  }

  setTable(table: Table): void {
    this.table = table;
    const { gl, look } = this;
    if (look === null) return;
    table.chairs
      .slice(0, CHAIRS)
      .forEach((chair, i) =>
        upload(gl, this.pictures, i, drawChair(look, chair)),
      );
    upload(gl, this.pictures, CHAIRS, drawTop(look, table.mask));
    upload(gl, this.pictures, CHAIRS + 1, drawUnderTop(look));
    smaller(gl, this.pictures);
  }

  /** An animal has come. Until it has, its puzzle stands without it. */
  addFigure({ kind, body, shadow }: Figure): void {
    if (this.layerOf.size >= KINDS || this.layerOf.has(kind)) return;
    const layer = this.layerOf.size * 2;
    this.layerOf.set(kind, layer);
    upload(this.gl, this.figures, layer, body);
    upload(this.gl, this.figures, layer + 1, shadow);
    smaller(this.gl, this.figures);
  }

  /** The puzzles there are. What is there already is left as it is. */
  lay(tiles: readonly CrewTile[]): void {
    const { gl } = this;
    // Past what a graphics chip can hold, two thousand on any since 2015, the oldest are white slabs.
    const shown = [...tiles]
      .sort((a, b) => b.number - a.number)
      .slice(0, this.mostLayers);
    if (shown.length > this.room) this.makeRoom(shown.length);
    const next = new Map<string, Laid>();
    const free = [...Array(this.room).keys()];
    for (const { gameId } of shown) {
      const was = this.laid.get(gameId);
      if (was !== undefined) free.splice(free.indexOf(was.layer), 1);
    }
    let first = 0;
    let fresh = false;
    for (const tile of shown) {
      const was = this.laid.get(tile.gameId);
      const layer = was?.layer ?? free.shift()!;
      if (was === undefined) {
        fresh = true;
        this.bakeField(tile, layer);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blocks);
        put(gl, layer, BLOCKS, gl.RED, blocksOf(tile));
      }
      next.set(tile.gameId, { tile, layer, first });
      first += tile.rows * tile.cols;
    }
    this.laid = next;
    if (!fresh || this.field === null || this.blocks === null) return;
    smaller(gl, this.field);
    smaller(gl, this.blocks);
    this.putSquares(first);
  }

  private makeRoom(count: number): void {
    const { gl } = this;
    this.room = Math.min(this.mostLayers, Math.ceil(count / 32) * 32);
    gl.deleteTexture(this.field);
    gl.deleteTexture(this.blocks);
    this.field = stack(gl, FIELD, this.room, gl.RGBA8, true);
    this.blocks = stack(gl, BLOCKS, this.room, gl.R8, true);
    this.laid.clear();
  }

  private bakeField(tile: CrewTile, layer: number): void {
    const { gl, look } = this;
    if (look === null) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.field);
    put(gl, layer, FIELD, gl.RGBA, fieldOf(tile, look.people));
  }

  private putSquares(count: number): void {
    const { gl } = this;
    const high = Math.max(1, Math.ceil(count / SQUARES_WIDE));
    const all = new Uint8Array(SQUARES_WIDE * high * 4);
    for (const { tile, first } of this.laid.values())
      all.set(squaresOf(tile), first * 4);
    gl.deleteTexture(this.squares);
    this.squares = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.squares);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      SQUARES_WIDE,
      high,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      all,
    );
  }

  /** Press the words into a slab that is about to be seen from under. */
  press(slab: Slab, words: Pressed): void {
    if (this.look === null) return;
    for (const [one] of this.underOf)
      if (one !== slab && one.held === null && one.up <= 0)
        this.underOf.delete(one);
    const taken = new Set(this.underOf.values());
    const layer =
      this.underOf.get(slab) ??
      [...Array(UNDERSIDES).keys()].find((i) => !taken.has(i)) ??
      0;
    this.underOf.set(slab, layer);
    upload(this.gl, this.undersides, layer, drawUnderside(this.look, words));
    smaller(this.gl, this.undersides);
  }

  resize({ w, h }: Pick<Frame, "w" | "h">, density: number): void {
    this.canvas.width = Math.round(w * density);
    this.canvas.height = Math.round(h * density);
  }

  draw(world: World, cam: Camera, frame: Frame): void {
    const { gl, look } = this;
    if (look === null) return;
    const pool = 3 + Math.sqrt(world.slabs.length) * 0.72;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.CULL_FACE);
    const ground = this.programs.ground;
    const mid = toScreen(frame, cam, { x: 0, y: 0 });
    gl.useProgram(ground.program);
    gl.uniform2f(ground.at["uView"]!, frame.w, frame.h);
    gl.uniform2f(ground.at["uMid"]!, mid.x, mid.y);
    gl.uniform1f(ground.at["uReach"]!, Math.max(frame.w, frame.h) * 0.62);
    gl.uniform3fv(ground.at["uGround"]!, look.ground);
    gl.uniform3fv(ground.at["uFar"]!, look.far);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    this.shade(
      frame,
      cam,
      look,
      world.slabs.flatMap((s) => groundShade(s, look.dark)),
    );
    this.drawSlabs(world, frame, cam, look, pool, false);
    this.drawTable(world.table.turn, frame, cam, look, pool);
    this.drawAnimals(world, frame, cam, look, pool, false);
    const lifted = world.slabs.filter((slab) => slab.up > 0.001);
    this.shade(
      frame,
      cam,
      look,
      lifted.flatMap((s) => airShade(s, look.dark)),
    );
    this.drawSlabs(world, frame, cam, look, pool, true);
    this.drawAnimals(world, frame, cam, look, pool, true);
  }

  /** Point a program at the view. */
  private view({ program, at }: Program, frame: Frame, cam: Camera): void {
    const { gl } = this;
    gl.useProgram(program);
    gl.uniform2f(at["uView"]!, frame.w, frame.h);
    gl.uniform3f(at["uCam"]!, cam.x, cam.y, cam.s);
    gl.uniform1f(at["uF"]!, focal(frame));
    gl.uniform2f(at["uLean"]!, ...LEAN);
  }

  private shade(
    frame: Frame,
    cam: Camera,
    look: Look,
    rows: readonly number[],
  ): void {
    if (rows.length === 0) return;
    const { gl } = this;
    this.view(this.programs.shade, frame, cam);
    gl.uniform3fv(this.programs.shade.at["uShade"]!, look.shade);
    gl.bindVertexArray(this.shades.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shades.rows);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rows.length / SHADE_ROW);
  }

  private drawSlabs(
    world: World,
    frame: Frame,
    cam: Camera,
    look: Look,
    pool: number,
    lifted: boolean,
  ): void {
    const { gl } = this;
    if (this.rows.length < world.slabs.length * SLAB_ROW)
      this.rows = new Float32Array((world.slabs.length + 16) * SLAB_ROW);
    let n = 0;
    for (const slab of world.slabs) {
      if (slab.up > 0.001 !== lifted || slab.here < 0.01) continue;
      this.rows.set(this.rowOf(slab), n * SLAB_ROW);
      n += 1;
    }
    if (n === 0) return;
    const { at } = this.programs.slab;
    this.view(this.programs.slab, frame, cam);
    gl.uniform1f(at["uDark"]!, look.dark ? 1 : 0);
    gl.uniform1f(at["uStrength"]!, look.dark ? 0.62 : 0.66);
    gl.uniform1f(at["uPool"]!, pool);
    gl.uniform3fv(at["uPeople"]!, look.people.flat());
    for (const [name, colour] of [
      ["uPaper", look.paper],
      ["uBlock", look.block],
      ["uClay", look.clay],
      ["uDeep", look.deep],
      ["uRing", look.ring],
    ] as const)
      gl.uniform3fv(at[name]!, colour as Rgb);
    // The lamp hangs over the reader's left, and comes along with the view.
    gl.uniform2f(at["uLamp"]!, -2.6 + cam.x * 0.55, -3.4 + cam.y * 0.55);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.squares);
    [this.field, this.blocks, this.undersides].forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    });
    gl.bindVertexArray(this.slabs.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.slabs.rows);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.rows.subarray(0, n * SLAB_ROW),
      gl.DYNAMIC_DRAW,
    );
    gl.enable(gl.CULL_FACE);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.corners, n);
    gl.disable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0);
  }

  private rowOf(slab: Slab): readonly number[] {
    const up = Math.max(0, slab.up);
    const laid =
      slab.tile === null ? undefined : this.laid.get(slab.tile.gameId);
    const { rows, cols, order } = slab.tile ?? { rows: 1, cols: 1, order: [] };
    return [
      slab.drawX,
      slab.drawY,
      // One that comes back with the table comes down into its place.
      slab.z + up * 0.05 + (1 - slab.here) * 0.5,
      slab.size,
      slab.tiltX + slab.levelX * (1 - up),
      slab.tiltY + slab.levelY * (1 - up),
      slab.yaw + (1 - slab.here) * 0.12,
      slab.flip,
      slab.at,
      slab.settle,
      slab.colour,
      Math.min(1, slab.alone) + (slab.ringed ? 2 : 0),
      laid?.layer ?? -1,
      laid?.first ?? 0,
      cols,
      rows,
      order.length,
      fillOf(Math.max(rows, cols)),
      this.underOf.get(slab) ?? -1,
      Math.min(1, slab.here * 2.6),
      slab.only,
      0,
      0,
      0,
    ];
  }

  private drawTable(
    turned: number,
    frame: Frame,
    cam: Camera,
    look: Look,
    pool: number,
  ): void {
    const { gl } = this;
    const chairs = this.table.chairs.slice(0, CHAIRS);
    // Many people: smaller chairs, so twelve fit round.
    const width = CHAIR * (chairs.length > 7 ? 0.74 : 1);
    const places = chairs.map(({ turn, up }) => {
      const far = TABLE_RADIUS + (up ? 0.03 : 0.105);
      return { turn, x: Math.cos(turn) * far, y: Math.sin(turn) * far };
    });
    this.shade(frame, cam, look, [
      ...places.flatMap(({ x, y }, i) =>
        chairs[i]!.asked
          ? []
          : [x + 0.012, y + 0.028, -THICK, width * 0.42, 0.028, 0.36, 0, 1],
      ),
      ...[0.03, 0.075, -THICK, TABLE_RADIUS * 0.97, 0.06],
      ...[look.dark ? 0.54 : 0.34, 0, 1],
    ]);
    const { picture } = this.programs;
    this.view(picture, frame, cam);
    gl.uniform1f(picture.at["uDark"]!, look.dark ? 1 : 0);
    gl.uniform1f(picture.at["uPool"]!, pool);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures);
    // The pictures' colours are already times their alpha.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.quad);
    const lay = (
      layer: number,
      x: number,
      y: number,
      z: number,
      wide: number,
      turn = 0,
      tint = 1,
    ): void => {
      gl.uniform4f(picture.at["uAt"]!, x, y, z, wide / 2);
      gl.uniform1f(picture.at["uTurn"]!, turn);
      gl.uniform1f(picture.at["uLayer"]!, layer);
      gl.uniform1f(picture.at["uTint"]!, tint);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    places.forEach(({ x, y, turn }, i) => {
      // A shell has a side: the same picture a few times over, darker lower down.
      const sides = chairs[i]!.asked
        ? ([[-0.05, 1]] as const)
        : ([
            [-0.05, 0.66],
            [-0.02, 0.76],
            [0.01, 0.86],
            [0.035, 1],
          ] as const);
      for (const [z, tint] of sides)
        lay(i, x, y, z, width, turn + Math.PI / 2, tint);
    });
    for (let k = 0; k < 4; k += 1)
      lay(CHAIRS + 1, 0, 0, TABLE_HIGH - 0.045 + k * 0.012, TABLE_RADIUS * 2);
    lay(CHAIRS, 0, 0, TABLE_HIGH, TABLE_RADIUS * 2, turned);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The far ones first. One in a hand is over everything. */
  private drawAnimals(
    world: World,
    frame: Frame,
    cam: Camera,
    look: Look,
    pool: number,
    held: boolean,
  ): void {
    const { gl } = this;
    const animals = [...world.herd.animals.values()]
      .filter((a) => a.here > 0.02 && (a.held !== null) === held)
      .sort((a, b) => a.y - b.y);
    if (animals.length === 0) return;
    const { figure } = this.programs;
    this.view(figure, frame, cam);
    gl.uniform1f(figure.at["uDark"]!, look.dark ? 1 : 0);
    gl.uniform1f(figure.at["uPool"]!, pool);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.figures);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.quad);
    for (const animal of animals) {
      const layer = this.layerOf.get(animal.kind);
      if (layer !== undefined)
        this.drawAnimal(world, animal, layer, look, world.herd.width(cam.s));
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
  }

  private drawAnimal(
    world: World,
    animal: Animal,
    layer: number,
    look: Look,
    full: number,
  ): void {
    const { gl } = this;
    const { at } = this.programs.figure;
    const held = animal.held !== null;
    const wide = full * (0.6 + 0.4 * animal.here);
    const over = held && Math.hypot(animal.x, animal.y) < TABLE_RADIUS;
    let z = animal.onTable || over ? TABLE_HIGH : 0;
    let lean = animal.lean;
    const slab =
      held || animal.onTable ? null : world.slabAt(animal.x, animal.y);
    if (slab !== null) {
      // It rides the slab it stands on.
      z +=
        slab.z +
        Math.sin(slab.tiltX) * (animal.y - slab.y) -
        Math.sin(slab.tiltY) * (animal.x - slab.x);
      lean += slab.tiltY * 0.55;
    }
    const put = (
      which: number,
      [x, y]: readonly [number, number],
      [w, h]: readonly [number, number],
      turn: number,
      steps: readonly [number, number, number, number],
      alpha: number,
      tint: Rgb,
    ): void => {
      gl.uniform1f(at["uLayer"]!, which);
      gl.uniform3f(at["uAt"]!, x, y, z);
      gl.uniform2f(at["uSize"]!, w / 2, h / 2);
      gl.uniform1f(at["uLeans"]!, turn);
      gl.uniform4f(at["uSteps"]!, ...steps);
      gl.uniform1f(at["uAlpha"]!, alpha);
      gl.uniform3fv(at["uTint"]!, tint);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const { high, here } = animal;
    const foot = FOOT - 0.5;
    put(
      layer + 1,
      [animal.x + high * 0.3, animal.y + high * 0.36],
      [wide, wide],
      0,
      [0, -wide * foot, 0, 0],
      (look.dark ? 0.87 : 0.62) * here * (1 - Math.min(0.55, high * 1.4)),
      [1, 1, 1],
    );
    const squash = Math.min(0.3, Math.max(-0.3, animal.squash));
    // On its feet it leans from them. In a hand it hangs from its back.
    const hangs = held && world.hands.get(animal.held!)?.moved === true;
    const pivot = hangs ? 0.27 : 0;
    put(
      layer,
      [animal.x, animal.y],
      [wide * (1 + squash * 0.5), wide * (1 - squash)],
      lean,
      [0, wide * (pivot - foot), 0, -high - wide * pivot],
      Math.min(1, here * 1.3),
      look.dark ? MOONLIT : [1, 1, 1],
    );
  }

  /** Give the graphics chip back what this holds. */
  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** Under a slab in its bed, and the bed itself once the slab is out of it. */
function groundShade(slab: Slab, dark: boolean): number[] {
  if (slab.here < 0.01) return [];
  const out = Math.min(1, Math.max(0, slab.up * 3));
  const bed = [
    ...[slab.x + 0.012, slab.y + 0.022, -THICK, SLAB / 2, 0.035],
    ...[(dark ? 0.64 : 0.34) * slab.here ** 2 * (1 - out), slab.yaw, 0.1],
  ];
  return out === 0
    ? bed
    : [
        ...bed,
        ...[slab.x, slab.y, -THICK, SLAB / 2 - 0.01, 0.02],
        ...[0.2 * out, slab.set, 0.1],
      ];
}
/** Under a slab in the air: further off and softer the higher it is, and thin while it turns over. */
function airShade(slab: Slab, dark: boolean): number[] {
  const up = Math.min(1.1, Math.max(0, slab.up));
  const thin = Math.abs(Math.cos(slab.flip));
  return [
    slab.drawX + (0.05 + 0.09 * up) * slab.size,
    slab.drawY + (0.05 + 0.15 * up) * slab.size,
    0,
    (slab.size / 2) * (0.35 + 0.65 * thin),
    0.03 + 0.13 * up * slab.size,
    (dark ? 0.62 : 0.42) * Math.min(1, up * 4) * (1 - 0.3 * up),
    slab.yaw,
    0.12,
  ];
}

// WebGL

function build(gl: Gl, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true)
      throw new Error(
        gl.getShaderInfoLog(shader) ?? "a shader did not compile",
      );
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true)
    throw new Error(gl.getProgramInfoLog(program) ?? "a program did not link");
  const at: Record<string, WebGLUniformLocation> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i += 1) {
    const name = gl.getActiveUniform(program, i)!.name;
    at[name.replace("[0]", "")] = gl.getUniformLocation(program, name)!;
  }
  return { program, at };
}

/** A shape, and a row of four-float columns for each copy of it to be drawn. */
function rowsOver(
  gl: Gl,
  shape: Float32Array,
  parts: readonly number[],
  rowFloats: number,
): { vao: WebGLVertexArrayObject; rows: WebGLBuffer } {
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

/** An empty stack of pictures, all one size. */
function stack(
  gl: Gl,
  size: number,
  layers: number,
  format: GLenum,
  smooth: boolean,
): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(
    gl.TEXTURE_2D_ARRAY,
    Math.floor(Math.log2(size)) + 1,
    format,
    size,
    size,
    layers,
  );
  const set = (name: GLenum, value: GLenum): void =>
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, name, value);
  set(gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
  set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** Write one layer of the stack that is bound. */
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
    gl.TEXTURE_2D_ARRAY,
    0,
    0,
    0,
    layer,
    canvas.width,
    canvas.height,
    1,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    canvas,
  );
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}

/** Make the smaller sizes of a stack from its full one. */
function smaller(gl: Gl, texture: WebGLTexture): void {
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}

/** The slab: a rounded top, an underside and a side. Seven floats a corner: place, normal, which face. */
function slabMesh(): Float32Array {
  const radius = 0.045;
  const ring: [number, number, number, number][] = [];
  for (const [cx, cy, from] of [
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
    [1, -1, 270],
  ] as const)
    for (let k = 0; k <= 4; k += 1) {
      const a = ((from + (k * 90) / 4) * Math.PI) / 180;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const mid = 0.5 - radius;
      ring.push([cx * mid + c * radius, cy * mid + s * radius, c, s]);
    }
  const out: number[] = [];
  const corner = (
    [x, y]: readonly number[],
    z: number,
    normal: readonly [number, number, number],
    face: number,
  ): void => void out.push(x!, y!, z, ...normal, face);
  const round = (
    each: (a: (typeof ring)[number], b: (typeof ring)[number]) => void,
  ): void => ring.forEach((a, i) => each(a, ring[(i + 1) % ring.length]!));
  // The underside and the side first, then the top. With the faces that look away left out, that order
  // is right for a slab whichever way up it is, and no depth is kept.
  round((a, b) => {
    for (const p of [[0, 0], b, a]) corner(p, -THICK, [0, 0, -1], 2);
  });
  round((a, b) => {
    const [na, nb] = [
      [a[2], a[3], 0],
      [b[2], b[3], 0],
    ] as const;
    corner(a, 0, na, 1);
    corner(a, -THICK, na, 1);
    corner(b, 0, nb, 1);
    corner(b, 0, nb, 1);
    corner(a, -THICK, na, 1);
    corner(b, -THICK, nb, 1);
  });
  round((a, b) => {
    for (const p of [[0, 0], a, b]) corner(p, 0, [0, 0, 1], 0);
  });
  return new Float32Array(out);
}
