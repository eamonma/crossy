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
// An ending is a maker's pictures, each a part of it, or a strip of boards or a show, each of which is one part whole.
// All of them are played by the page's own clock (film.ts, reel.ts, stripPlay.ts, stagePlay.ts). Nothing is drawn
// here: EndingBoard, StripBoard and StagedBoard do.
import { readStrip } from "@crossy/boards";
import type { GridSize } from "@crossy/boards";
import { PICTURE_HASH } from "@crossy/protocol";
import type { ArtFrame } from "@crossy/protocol";
import type { Strip } from "@crossy/protocol/boards";
import type { Show } from "@crossy/protocol/stage";
import { readShow } from "@crossy/stage";
import { readFilm } from "./film";
import type { Film } from "./film";
import type { EndingPart } from "./part";
import { Reel } from "./reel";
import type { Unpack } from "./reel";
import { StagePlay } from "./stagePlay";
import { StripPlay } from "./stripPlay";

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
export class EndingPiece implements EndingPart {
  private reel: Reel | null = null;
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
  /** The last frame of one asked for again is all there is to go back to, so it is held longer. */
  tail(again: boolean): number {
    return again ? STILL_MS : TAIL_MS;
  }
  get words(): readonly (string | null)[] {
    return [this.alt];
  }
  get hasLast(): boolean {
    return this.last !== null;
  }

  /** From its first frame, once that can be drawn. */
  async rewind(): Promise<void> {
    this.reel?.close();
    this.reel = new Reel(this.film, this.unpacking);
    this.fade = null;
    this.mix = 0;
    await this.reel.reach(0);
  }

  /** Its last frame, made once. */
  whenLast(): Promise<void> {
    this.lasting ??= (async () => {
      const reel = new Reel(this.film, this.unpacking);
      await reel.reach(this.film.frames.length - 1);
      reel.close();
      this.last ??= reel.canvas;
    })();
    return this.lasting;
  }

  /** Its last frame and nothing before it. */
  async hold(): Promise<void> {
    await this.whenLast();
    this.reel?.close();
    this.reel = null;
  }

  /** As it stands `ms` into the play. True when the picture changed. */
  tick(ms: number, now: number): boolean {
    const { reel } = this;
    if (reel === null) return false;
    if (this.isCut && ms > CUT_MS - CUT_AHEAD_MS) void this.whenLast();
    if (this.isCut && ms >= CUT_MS) this.endBy(now, CUT_FADE_MS);
    let changed = false;
    if (this.fade !== null) {
      const mix = Math.min(1, (now - this.fade.from) / this.fade.ms);
      changed = mix !== this.mix;
      this.mix = mix;
    }
    if (this.mix < 1 && reel.show(reel.frameAt(ms))) changed = true;
    if (reel.ended) this.last ??= reel.canvas;
    return changed;
  }
  /** Fade into the last frame, from now or from when it is ready. */
  endBy(now: number, ms: number): void {
    if (this.last !== null) this.fade ??= { from: now, ms };
    else void this.whenLast();
  }
  get done(): boolean {
    return this.reel === null || this.reel.ended || this.mix === 1;
  }

  /** The picture as it stands, for whoever measures it. */
  standing(): HTMLCanvasElement | null {
    return this.mix > 0.5 || this.reel === null ? this.last : this.reel.canvas;
  }

  draw(paint: CanvasRenderingContext2D, w: number, h: number): void {
    paint.globalCompositeOperation = "source-over";
    paint.clearRect(0, 0, w, h);
    const [from, to] = [this.reel?.canvas ?? null, this.last];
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
    this.reel?.close();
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
  /** All that plays. None until it has been fetched. */
  readonly parts: readonly EndingPart[];
  /** The same for whoever draws pictures, the first lowest. */
  readonly pieces: readonly EndingPiece[];
  /** The same for whoever draws a strip of boards. */
  readonly strip: StripPlay | null;
  /** The same for whoever draws a show. */
  readonly staged: StagePlay | null;
  /** It can be asked for again. */
  readonly replays: boolean;
  /** It had a sound of its own, and that was heard on this screen. The finish then makes none. */
  readonly heard: boolean;
}

export const NO_ENDING: EndingView = {
  shows: "nothing",
  again: false,
  over: null,
  span: null,
  known: false,
  parts: [],
  pieces: [],
  strip: null,
  staged: null,
  replays: false,
  heard: false,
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
  /** The puzzle's grid, which a strip is played over. */
  readonly grid: GridSize;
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

/** What the answer says there is: a strip, or a show, or pictures, or nothing. */
interface Ending {
  readonly strip: Strip | null;
  readonly show: Show | null;
  readonly layers: readonly Layer[];
}
const NOTHING: Ending = { strip: null, show: null, layers: [] };
function readEnding(body: unknown): Ending {
  const said = body as { strip?: unknown; show?: unknown } | null;
  return {
    strip: readStrip(said?.strip),
    show: readShow(said?.show),
    layers: readLayers(body),
  };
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
  private ending: Ending = NOTHING;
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
    void this.ask().then(async (ending) => {
      if (this.gone) return;
      this.ending = ending;
      const { strip, show, layers } = ending;
      if (strip === null && show === null && layers.length === 0)
        return this.none();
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

  /** The one place where an ending says that it has a sound of its own. Whoever plays that sound calls this as it
   * begins, and so before the finish goes on, and only where it is really heard: its own switch is on and the
   * browser lets it sound. The finish's piece then gives way to it, on the website (finishSound/) and on a party TV
   * (party/sound/). An ending that is only pictures or a strip of boards never calls it. */
  sounds(): void {
    this.set({ heard: true });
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
    this.now.parts.forEach((part) => part.close());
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
    const nothing = this.opened && this.now.parts.length === 0;
    return this.now.known && !this.wants.plain && !nothing;
  }
  private get moves(): boolean {
    return !this.wants.reduced && this.now.parts.some((part) => part.moves);
  }
  private get length(): number {
    return Math.max(0, ...this.now.parts.map((part) => part.length));
  }
  /** How long it stays once it has played, or where it does not move. */
  private tail(moves: boolean, again: boolean): number {
    if (!moves) return STILL_MS;
    return Math.max(...this.now.parts.map((part) => part.tail(again)));
  }

  private async ask(): Promise<Ending> {
    for (let left = TRIES; left > 0; left -= 1) {
      try {
        const answer = await inTime(this.source.ask());
        if (answer.ok) return readEnding(await answer.json());
        // None, or none yet: a show may still be in the making. Nobody waits for that or is told of it, and whoever
        // opens the room later asks anew.
        if (answer.status < 500) return NOTHING;
      } catch {
        // The line is down, for now.
      }
      if (left > 1) await wait(RETRY_MS);
    }
    return NOTHING;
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
    this.opening ??= this.openAll().then((what) => {
      this.opened = true;
      this.set(what);
      if (this.now.parts.length === 0) {
        this.set({ replays: false });
        return this.none();
      }
      const { length } = this;
      this.set({ span: LATE_MS + length + this.tail(length > 0, false) });
    });
    return this.opening;
  }
  private async openAll(): Promise<Partial<EndingView>> {
    const { strip, show } = this.ending;
    if (strip !== null) return this.openStrip(strip);
    if (show === null) return this.openPieces();
    // All of it came with the answer.
    const staged = new StagePlay(show);
    return { parts: [staged], staged };
  }
  private async openPieces(): Promise<Partial<EndingView>> {
    const opened = await Promise.all(
      this.ending.layers.map((layer) => this.openOne(layer)),
    );
    const pieces = opened.filter((piece) => piece !== null);
    return { parts: pieces, pieces };
  }
  /** Its shapes came with the answer. A maker's own picture on one of its boards is fetched, and stands still. */
  private async openStrip(strip: Strip): Promise<Partial<EndingView>> {
    const pictures = new Map<string, CanvasImageSource>();
    await Promise.all(
      strip.things.map(async ({ id, picture }) => {
        if (picture === undefined) return;
        const film = await this.film(picture);
        if (film === null) return;
        const reel = new Reel(film, this.unpacking);
        await reel.reach(0);
        reel.close();
        if (reel.index === 0) pictures.set(id, reel.canvas);
      }),
    );
    const play = new StripPlay(strip, this.source.grid, pictures);
    return { parts: [play], strip: play };
  }
  private async openOne(layer: Layer): Promise<EndingPiece | null> {
    const film = await this.film(layer.picture);
    const { frame, alt, over } = layer;
    return film && new EndingPiece(frame, alt, over, film, this.unpacking);
  }
  private async film(hash: string): Promise<Film | null> {
    try {
      const answer = await inTime(this.source.read(hash));
      if (!answer.ok) return null;
      return readFilm(new Uint8Array(await inTime(answer.arrayBuffer())));
    } catch {
      return null;
    }
  }

  /** The first thing that is to be seen of each can be drawn. */
  private async ready(): Promise<void> {
    await Promise.all(
      this.now.parts.map((part) => (this.moves ? part.rewind() : part.hold())),
    );
  }

  /** The pictures are here. */
  private async come(): Promise<void> {
    const waits = (): boolean =>
      !this.gone && !this.wants.plain && this.holds && !this.asked;
    if (!waits() || this.now.parts.length === 0) return;
    await this.ready();
    const early = this.landedAt! + SETTLE_MS - Date.now();
    if (early > 0) await wait(early);
    if (waits()) this.play(false);
  }

  private play(again: boolean): void {
    this.stop();
    this.startedAt = Date.now();
    const { moves } = this;
    const length = moves ? this.length : 0;
    const tail = this.tail(moves, again);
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
      const { parts } = this.now;
      const changed = parts.filter((part) =>
        part.tick(now - this.startedAt, now),
      );
      if (changed.length > 0) this.drawers.forEach((drawer) => drawer());
      if (now - this.startedAt < length || !parts.every((part) => part.done))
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
