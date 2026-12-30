// The first search on a puzzle, played as it happens. With theme entries: they wait above the grid,
// take the places the search gives them, the black squares settle round them with their partners,
// and the letters fill in. Without: the letters fill in.
//
// Everything shown is in the trace. The search is far quicker than an eye, so this picks what to
// show and never makes anything up. Letters and black squares that the search was told to keep stand
// in their places from the first frame to the last:
// - While the search runs, one arrangement at a time from those it has been through, the newest,
//   with the black squares it tried there, in a lighter shade: they are not settled.
// - Once it ends, the arrangement that worked: the black squares that stayed, in the order they
//   went in, then every step of the fill, slowly where a letter lasted.
// How many arrangements were tried is said in words beside it, so what was not shown is not hidden.
import { BuildStory } from "./buildStory";
import type { Arrangement } from "./buildStory";
import {
  placedSquares,
  sendAll,
  settleSquares,
  tryArrangement,
} from "./arranging";
import { FillStory } from "@crossy/studio-desk";
import { LetterPlay } from "./letterPlay";
import { Scene } from "./scene";
import type { Shape } from "../../grid/units";
import type {
  BuildTraceChunk,
  RunEnding,
  RunKind,
  TraceChunk,
  TraceLog,
} from "../contracts";

export type Stage =
  /** Theme entries are held above the grid. */
  | "waiting"
  /** The search is trying arrangements of them. */
  | "trying"
  /** The letters follow a search that is under way. */
  | "following"
  /** It is over, and the grid it found comes together. */
  | "placing"
  | "blackSquares"
  | "letters"
  | "settling"
  | "done";

/** The theme entries are read before they move, however quick the search was. */
const READ_MS = 750;
/** One arrangement of theme entries, from its first move to the next one's. */
const BEAT_MS = 950;
/** The grid that was found: its entries, its black squares, its letters. */
const PLACE_MS = 560;
const SQUARES_MS = 900;

/** The time the letters take, longer in a larger grid. */
export const lettersMs = (squares: number): number =>
  Math.min(2300, 600 + squares * 9);

export class FirstSearch {
  readonly scene: Scene;
  stage: Stage;
  /** Arrangements of theme entries the search has been through so far. */
  get arrangementsTried(): number {
    return this.build.tried;
  }
  private readonly build = new BuildStory();
  private readonly fill = new FillStory();
  private letters: LetterPlay | null = null;
  private read = 0;
  private clock = 0;
  private shown: Arrangement | null = null;

  constructor(
    shape: Shape,
    /** A build makes a whole grid. A fill has its black squares already, and letters go in. */
    private readonly kind: RunKind,
    private readonly log: TraceLog,
    /** The maker's own letters, which neither changes. */
    private readonly own: ReadonlyMap<number, string> = new Map(),
  ) {
    this.scene = new Scene(shape);
    this.stage = kind === "fill" ? "following" : "waiting";
    this.scene.own = own;
    if (kind === "build") return;
    this.letters = new LetterPlay(this.fill, this.scene, new Set(own.keys()));
  }

  /** The scene is the whole grid, not letters over one that is there. */
  get whole(): boolean {
    return this.kind === "build";
  }

  /** Go on by `dt` milliseconds. `ending` is null while the search runs. */
  tick(dt: number, ending: RunEnding | null): void {
    this.take();
    this.clock += dt;
    this.go(dt, ending);
    this.scene.step(dt);
  }

  private take(): void {
    const { chunks } = this.log;
    for (; this.read < chunks.length; this.read++) {
      const chunk = chunks[this.read]!;
      if (this.kind === "fill") {
        this.fill.feed(chunk as TraceChunk);
        if (chunk.open !== undefined) this.scene.numbers = this.fill.numbers;
        continue;
      }
      this.build.feed(chunk as BuildTraceChunk);
      if (chunk.open === undefined) continue;
      this.scene.setBlack(this.build.fixedBlack);
      this.scene.lineUp(this.build.themeEntries);
      this.to("waiting");
    }
  }

  /** The theme entries have been up long enough to read. */
  private get ready(): boolean {
    const { size, themeEntries } = this.build;
    return size > 0 && (themeEntries.length === 0 || this.clock >= READ_MS);
  }

  private to(stage: Stage): void {
    this.stage = stage;
    this.clock = 0;
  }

  private go(dt: number, ending: RunEnding | null): void {
    const { scene, build } = this;
    switch (this.stage) {
      case "waiting":
      case "trying": {
        if (this.stage === "waiting" && !this.ready && worked(ending)) return;
        if (ending === "filled" && build.chosen !== null)
          return this.place(build.chosen);
        if (ending !== null) {
          // No grid was found, so there is none to show.
          scene.forget();
          scene.release();
          scene.clearBlack();
          return this.to("settling");
        }
        const newest = build.arrangements.at(-1);
        if (
          newest !== undefined &&
          newest !== this.shown &&
          (this.stage === "waiting" || this.clock >= BEAT_MS)
        )
          this.tryOne(newest);
        return;
      }
      case "following": {
        const letters = this.letters!;
        letters.follow(dt);
        if (ending === null) return;
        if (ending !== "filled") return this.to("settling");
        letters.finish(lettersMs(letters.left));
        return this.to("letters");
      }
      case "placing":
        if (this.clock < PLACE_MS) return;
        settleSquares(scene, build, SQUARES_MS);
        if (build.fill !== null) this.fill.feed(build.fill);
        // The numbers come in with the last black squares: until those are down there is no
        // telling what they are.
        scene.after(SQUARES_MS * 0.8, () => {
          scene.numbers = this.fill.numbers;
        });
        return this.to("blackSquares");
      case "blackSquares":
        // The letters start as the last black squares come down.
        if (this.clock < SQUARES_MS + 120) return;
        if (build.fill === null) return this.to("settling");
        this.letters = new LetterPlay(
          this.fill,
          scene,
          new Set([...placedSquares(build), ...this.own.keys()]),
        );
        this.letters.finish(lettersMs(this.letters.left));
        return this.to("letters");
      case "letters":
        this.letters!.tick(dt);
        if (this.letters!.done) this.to("settling");
        return;
      case "settling":
        if (scene.still || this.clock > 900) this.to("done");
        return;
      case "done":
        return;
    }
  }

  private tryOne(arrangement: Arrangement): void {
    this.shown = arrangement;
    this.to("trying");
    tryArrangement(this.scene, this.build, arrangement);
  }

  private place(arrangement: Arrangement): void {
    const { scene } = this;
    scene.forget();
    scene.clearBlack();
    sendAll(scene, arrangement, true);
    this.to("placing");
  }
}

/** Not over, or over with a grid to show. */
const worked = (ending: RunEnding | null): boolean =>
  ending === null || ending === "filled";
