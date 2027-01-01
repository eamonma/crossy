// When a solved puzzle's ending is shown on one screen, and what the finish waits for (PROTOCOL.md section
// 12, "Showing an ending"). One of these to a room. It asks once, when the game is over:
//
//   saw the last letter   the finish waits. The letters settle, the ending plays once, and the finish goes on.
//                         No ending, and it goes on at once. Pictures that are not here LATE_MS after the
//                         letter are not waited for, and the finish goes on without them.
//   opened afterwards     nothing by itself, and no picture is fetched.
//   replay                once more from its first frame, over the board at rest, which then comes back.
//
// The finished board at rest has everybody's colours, so an ending never stays on it.
//
// Less motion: the last picture alone, held a moment. Pictures left out: nothing is shown,
// but in a room with a TV the page still learns how long the TV will take, so it says no title before it.
// A picture is played by the page's own clock (film.ts, strip.ts). It draws nothing itself: EndingBoard does.
import { PICTURE_HASH } from "@crossy/protocol";
import type { ArtFrame } from "@crossy/protocol";
import { readFilm } from "./film";
import type { Film } from "./film";
import { Strip } from "./strip";
import type { Unpack } from "./strip";

/** The last letter is seen before anything moves. */
export const SETTLE_MS = 450;
/** How long after the last letter the pictures may take before the finish goes on without them. */
export const LATE_MS = 1500;
/** The longest a round is played. It is cut there, by a fade into its last frame. */
export const CUT_MS = 15_000;
const CUT_FADE_MS = 600;
/** The last frame of a round that is to be cut is made ready this long before. */
const CUT_AHEAD_MS = 4000;
/** The last frame is seen before the finish comes over it. */
export const TAIL_MS = 600;
/** How long an ending that does not move is held, and the last frame of one asked for again. */
export const STILL_MS = 2000;
/** A hidden page draws no frames. Past this the finish waits for none. */
const OVERDUE_MS = 1500;

const TRIES = 3;
const RETRY_MS = 700;
/** A question or a picture that takes longer than this is not coming. */
const GIVE_UP_MS = 20_000;

/** One picture of the ending, as it is now. */
export class EndingPiece {
  private strip: Strip | null = null;
  private last: HTMLCanvasElement | null = null;
  private lasting: Promise<void> | null = null;
  /** The fade into the last frame: when it began and how long it takes. */
  private fade: { readonly from: number; readonly ms: number } | null = null;
  private mix = 0;

  constructor(
    readonly frame: ArtFrame,
    readonly alt: string | null,
    /** It lies over the letters. */
    readonly over: boolean,
    readonly film: Film,
    private readonly unpacking: Unpack | undefined,
  ) {}

  get moves(): boolean {
    return this.film.length > 0;
  }
  private get isCut(): boolean {
    return this.film.length > CUT_MS;
  }
  /** How long it plays. */
  get length(): number {
    return this.isCut ? CUT_MS + CUT_FADE_MS : this.film.length;
  }
  get hasLast(): boolean {
    return this.last !== null;
  }

  /** From its first frame, once that can be drawn. */
  async rewind(): Promise<void> {
    this.strip?.close();
    this.strip = new Strip(this.film, this.unpacking);
    this.fade = null;
    this.mix = 0;
    await this.strip.reach(0);
  }

  /** Its last frame, made once. */
  whenLast(): Promise<void> {
    this.lasting ??= (async () => {
      const strip = new Strip(this.film, this.unpacking);
      await strip.reach(this.film.frames.length - 1);
      strip.close();
      this.last ??= strip.canvas;
    })();
    return this.lasting;
  }

  /** Its last frame and nothing before it. */
  async hold(): Promise<void> {
    await this.whenLast();
    this.strip?.close();
    this.strip = null;
  }

  /** As it stands `ms` into the play. True when the picture changed. */
  tick(ms: number, now: number): boolean {
    const { strip } = this;
    if (strip === null) return false;
    if (this.isCut && ms > CUT_MS - CUT_AHEAD_MS) void this.whenLast();
    if (this.isCut && ms >= CUT_MS) this.endBy(now, CUT_FADE_MS);
    let changed = false;
    if (this.fade !== null) {
      const mix = Math.min(1, (now - this.fade.from) / this.fade.ms);
      changed = mix !== this.mix;
      this.mix = mix;
    }
    if (this.mix < 1 && strip.show(strip.frameAt(ms))) changed = true;
    if (strip.ended) this.last ??= strip.canvas;
    return changed;
  }
  /** Fade into the last frame, from now or from when it is ready. */
  endBy(now: number, ms: number): void {
    if (this.last !== null) this.fade ??= { from: now, ms };
    else void this.whenLast();
  }
  get done(): boolean {
    return this.strip === null || this.strip.ended || this.mix === 1;
  }

  /** The picture as it stands, for whoever measures it. */
  standing(): HTMLCanvasElement | null {
    return this.mix > 0.5 || this.strip === null
      ? this.last
      : this.strip.canvas;
  }

  draw(paint: CanvasRenderingContext2D, w: number, h: number): void {
    paint.globalCompositeOperation = "source-over";
    paint.clearRect(0, 0, w, h);
    const [from, to] = [this.strip?.canvas ?? null, this.last];
    const mix = from === null ? 1 : to === null ? 0 : this.mix;
    // Adding one to the other as they trade places, so clear parts stay clear all the way.
    paint.globalCompositeOperation = "lighter";
    for (const [one, much] of [
      [from, 1 - mix],
      [to, mix],
    ] as const)
      if (one !== null && much > 0 && one.width > 0) {
        paint.globalAlpha = much;
        paint.drawImage(one, 0, 0, w, h);
      }
    paint.globalAlpha = 1;
  }

  close(): void {
    this.strip?.close();
  }
}

export interface EndingView {
  readonly shows: "nothing" | "playing";
  /** It plays because somebody asked for it again. */
  readonly again: boolean;
  /** When the finish went on (Date.now), or null while it waits. A screen that saw no last letter has
   * nothing to wait for and never reads it. */
  readonly over: number | null;
  /** How long after the last letter the whole ending is over on a screen that skips nothing: 0 for none,
   * null until it is known. */
  readonly span: number | null;
  /** The puzzle has an ending, whether or not this person has pictures drawn. */
  readonly known: boolean;
  /** What there is to draw, the first lowest. None until it has been fetched. */
  readonly pieces: readonly EndingPiece[];
  /** It can be asked for again. */
  readonly replays: boolean;
}

export const NO_ENDING: EndingView = {
  shows: "nothing",
  again: false,
  over: null,
  span: null,
  known: false,
  pieces: [],
  replays: false,
};

/** What this person asked for. */
export interface EndingWants {
  /** No pictures (Plain grid). */
  readonly plain: boolean;
  readonly reduced: boolean;
}

export interface EndingSource {
  /** `GET /games/{id}/ending`, by whatever lets this screen into the room. */
  readonly ask: () => Promise<Response>;
  /** `GET /games/{id}/pictures/{hash}`. */
  readonly read: (hash: string) => Promise<Response>;
}

interface Layer {
  readonly picture: string;
  readonly alt: string | null;
  readonly frame: ArtFrame;
  readonly over: boolean;
}

/** The layers that this page can draw. One that names no picture is drawn by something it does not know. */
function readLayers(body: unknown): readonly Layer[] {
  const art = (body as { art?: unknown } | null)?.art;
  if (!Array.isArray(art)) return [];
  return (art as Partial<Layer>[]).flatMap((one) => {
    const { picture, alt, frame, over } = one ?? {};
    return typeof picture === "string" &&
      PICTURE_HASH.test(picture) &&
      [frame?.x, frame?.y, frame?.w, frame?.h].every(Number.isFinite)
      ? [
          {
            picture,
            alt: typeof alt === "string" ? alt : null,
            frame: frame!,
            over: over === true,
          },
        ]
      : [];
  });
}

const wait = (ms: number): Promise<void> =>
  new Promise((done) => setTimeout(done, ms));
/** What comes of it, or a failure once it has taken too long. */
const inTime = <T>(coming: Promise<T>): Promise<T> =>
  new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("too long")), GIVE_UP_MS);
    void coming.then(done, fail).finally(() => clearTimeout(timer));
  });

export class EndingShow {
  private now: EndingView = NO_ENDING;
  private readonly listeners = new Set<() => void>();
  private readonly drawers = new Set<() => void>();
  private wants: EndingWants = { plain: false, reduced: false };
  private begun = false;
  private landedAt: number | null = null;
  private withTv = false;
  private layers: readonly Layer[] = [];
  private opening: Promise<void> | null = null;
  private opened = false;
  /** It was asked for again and its pictures are on their way. */
  private asked = false;
  /** Counts what has been shown, so that what was to end one does not end the next. */
  private turn = 0;
  private startedAt = 0;
  private raf = 0;
  private gone = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  /** What a key does while there is a way out of the ending (SkipEnding.tsx). The provider hears every key
   * first and asks this. */
  onKey: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    private readonly source: EndingSource,
    private readonly unpacking?: Unpack,
  ) {}

  view = (): EndingView => this.now;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  /** Told whenever a picture changed, which is not a new view. */
  onFrame = (drawer: () => void): (() => void) => {
    this.drawers.add(drawer);
    return () => this.drawers.delete(drawer);
  };

  /** The finish waits now, for the ending or to be told that there is none. */
  get holds(): boolean {
    return this.landedAt !== null && this.now.over === null;
  }

  /** The game is completed. `landedAt` is when this screen saw the last letter land (Date.now), or null for
   * one that did not. `withTv`: a TV in the room plays the ending too. */
  begin(landedAt: number | null, withTv: boolean): void {
    if (this.begun) return;
    this.begun = true;
    this.landedAt = landedAt;
    this.withTv = withTv;
    if (this.wants.plain && landedAt !== null) this.release(landedAt);
    else if (landedAt !== null)
      this.later(LATE_MS, () => {
        if (this.now.shows !== "playing") this.release();
      });
    void this.ask().then(async (layers) => {
      if (this.gone) return;
      this.layers = layers;
      if (layers.length === 0) return this.none();
      this.set({ known: true, replays: !this.wants.plain });
      if (landedAt !== null) await this.load();
    });
  }

  want(wants: EndingWants): void {
    const before = this.wants;
    this.wants = wants;
    if (wants.plain && !before.plain) {
      this.stop();
      this.set({ shows: "nothing", again: false });
      this.release();
    } else if (wants.reduced && this.now.shows === "playing") this.skip();
    this.set({ replays: this.offered });
  }

  /** To the finish, or out of a replay. */
  skip(): void {
    if (this.now.shows === "playing") this.finishPlay();
  }

  replay(): void {
    if (!this.now.replays || this.now.shows === "playing" || this.asked) return;
    this.asked = true;
    void this.open()
      .then(() => this.ready())
      .then(() => {
        this.asked = false;
        this.set({ replays: this.offered });
        if (!this.gone && this.now.replays) this.play(true);
      });
  }

  /** The board has gone from its finish, so a replay over it is over. */
  aside(): void {
    if (this.now.again) this.finishPlay();
  }

  dispose(): void {
    this.gone = true;
    this.stop();
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.now.pieces.forEach((piece) => piece.close());
  }
  /** An effect that React runs twice in development lets go once and takes up again. */
  revive(): void {
    this.gone = false;
  }

  private set(change: Partial<EndingView>): void {
    const next = { ...this.now, ...change };
    if (
      (Object.keys(change) as (keyof EndingView)[]).every(
        (key) => this.now[key] === next[key],
      )
    )
      return;
    this.now = next;
    this.listeners.forEach((listener) => listener());
  }
  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.gone) run();
    }, ms);
    this.timers.add(timer);
  }

  /** The finish goes on. */
  private release(at: number = Date.now()): void {
    if (this.landedAt !== null && this.now.over === null)
      this.set({ over: at });
  }
  private none(): void {
    this.set({ span: 0 });
    // As if it had never waited: everything that counts from the last letter still does.
    if (this.landedAt !== null) this.release(this.landedAt);
  }
  private get offered(): boolean {
    const { known, pieces } = this.now;
    return known && !this.wants.plain && !(this.opened && pieces.length === 0);
  }
  private get moves(): boolean {
    return !this.wants.reduced && this.now.pieces.some((piece) => piece.moves);
  }

  private async ask(): Promise<readonly Layer[]> {
    for (let left = TRIES; left > 0; left -= 1) {
      try {
        const answer = await inTime(this.source.ask());
        if (answer.ok) return readLayers(await answer.json());
        // It says so once and for all: the game was completed before anybody was told that it was.
        if (answer.status < 500) return [];
      } catch {
        // The line is down, for now.
      }
      if (left > 1) await wait(RETRY_MS);
    }
    return [];
  }

  /** What the finish of a screen that saw the last letter waits for. */
  private async load(): Promise<void> {
    if (this.wants.plain) {
      this.release();
      if (this.landedAt === null || !this.withTv) {
        // Nobody here has to know how long it is.
        this.set({ span: 0 });
        return;
      }
    }
    await this.open();
    await this.come();
  }
  /** Its pictures, fetched once. */
  private open(): Promise<void> {
    this.opening ??= Promise.all(
      this.layers.map((layer) => this.openOne(layer)),
    ).then((opened) => {
      this.opened = true;
      const pieces = opened.filter((piece) => piece !== null);
      if (pieces.length === 0) {
        this.set({ replays: false });
        return this.none();
      }
      const length = Math.max(...pieces.map((piece) => piece.length));
      this.set({
        pieces,
        span: LATE_MS + (length > 0 ? length + TAIL_MS : STILL_MS),
      });
    });
    return this.opening;
  }
  private async openOne(layer: Layer): Promise<EndingPiece | null> {
    try {
      const answer = await inTime(this.source.read(layer.picture));
      if (!answer.ok) return null;
      const bytes = await inTime(answer.arrayBuffer());
      const film = readFilm(new Uint8Array(bytes));
      if (film === null) return null;
      const { frame, alt, over } = layer;
      const piece = new EndingPiece(frame, alt, over, film, this.unpacking);
      return piece;
    } catch {
      return null;
    }
  }

  /** The first thing that is to be seen of each can be drawn. */
  private async ready(): Promise<void> {
    await Promise.all(
      this.now.pieces.map((piece) =>
        this.moves ? piece.rewind() : piece.hold(),
      ),
    );
  }

  /** The pictures are here. */
  private async come(): Promise<void> {
    const waits = (): boolean =>
      !this.gone && !this.wants.plain && this.holds && !this.asked;
    if (!waits() || this.now.pieces.length === 0) return;
    await this.ready();
    const early = this.landedAt! + SETTLE_MS - Date.now();
    if (early > 0) await wait(early);
    if (waits()) this.play(false);
  }

  private play(again: boolean): void {
    this.stop();
    this.startedAt = Date.now();
    const { moves } = this;
    const length = moves
      ? Math.max(...this.now.pieces.map((piece) => piece.length))
      : 0;
    const tail = moves && !again ? TAIL_MS : STILL_MS;
    this.set({
      shows: "playing",
      again,
      ...(!again && { span: this.startedAt - this.landedAt! + length + tail }),
    });
    if (!moves) {
      this.endIn(tail);
      return;
    }
    if (!again) this.endIn(length + OVERDUE_MS);
    const tick = (): void => {
      const now = Date.now();
      const { pieces } = this.now;
      const changed = pieces.filter((piece) =>
        piece.tick(now - this.startedAt, now),
      );
      if (changed.length > 0) this.drawers.forEach((drawer) => drawer());
      if (now - this.startedAt < length || !pieces.every((piece) => piece.done))
        this.raf = requestAnimationFrame(tick);
      else this.endIn(tail);
    };
    tick();
  }
  private endIn(ms: number): void {
    const { turn } = this;
    this.later(ms, () => {
      if (this.turn === turn) this.finishPlay();
    });
  }
  private stop(): void {
    this.turn += 1;
    cancelAnimationFrame(this.raf);
  }
  private finishPlay(): void {
    if (this.now.shows !== "playing") return;
    this.stop();
    this.set({ shows: "nothing", again: false });
    this.release();
  }
}
