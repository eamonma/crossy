// @vitest-environment happy-dom
// The website's speaker on a stand-in for Web Audio: what it starts, and every way that it starts nothing and says
// nothing. How it sounds is packages/finish-sound's to check.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const GRID = { cols: 5, rows: 5, blocks: new Set<number>() };

class Source {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  constructor(private readonly ctx: Audio) {}
  connect = <T>(next: T): T => next;
  disconnect = (): void => {};
  start = (): void => void (this.startedAt = this.ctx.currentTime);
  stop = (at = this.ctx.currentTime): void => void (this.stoppedAt = at);
}
class Audio {
  static all: Audio[] = [];
  /** The browser lets a page sound. */
  static allows = true;
  state = "suspended";
  sampleRate = 1000;
  destination = {};
  sources: Source[] = [];
  private since = performance.now();
  /** Its output has gone: it says it runs, and its clock stands still. */
  stuck = false;
  constructor() {
    Audio.all.push(this);
  }
  get currentTime(): number {
    return this.stuck ? 0 : (performance.now() - this.since) / 1000;
  }
  resume = (): Promise<void> => {
    if (!Audio.allows) return new Promise(() => {});
    this.state = "running";
    return Promise.resolve();
  };
  suspend = (): Promise<void> => {
    this.state = "suspended";
    return Promise.resolve();
  };
  decodeAudioData = () =>
    Promise.resolve({
      numberOfChannels: 2,
      getChannelData: () => new Float32Array(5200),
    });
  createBuffer = () => ({ getChannelData: () => new Float32Array(5200) });
  createGain = () => ({
    gain: { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {} }, // prettier-ignore
    connect: <T>(next: T): T => next,
    disconnect: () => {},
  });
  createBufferSource = (): Source => {
    const source = new Source(this);
    this.sources.push(source);
    return source;
  };
}
const started = (): Source[] =>
  Audio.all.flatMap(({ sources }) =>
    sources.filter(({ startedAt }) => startedAt !== null),
  );

let speaker: typeof import("./speaker");
let fetched: number;
beforeEach(async () => {
  vi.useFakeTimers();
  Audio.all = [];
  Audio.allows = true;
  fetched = 0;
  vi.stubGlobal("AudioContext", Audio);
  vi.stubGlobal("fetch", () => {
    fetched += 1;
    return Promise.resolve(new Response(new Uint8Array(4)));
  });
  vi.resetModules();
  speaker = await import("./speaker");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** The files are here, and the page has been let sound. */
async function ready(): Promise<void> {
  await speaker.readySpeaker();
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
}

describe("the speaker", () => {
  it("opens from a press, brings the files once, and sleeps until the finish", async () => {
    await ready();
    await ready();
    expect(Audio.all).toHaveLength(1);
    expect(Audio.all[0]!.state).toBe("suspended");
    expect(fetched).toBe(11);
    expect(started()).toHaveLength(0);
  });

  it("plays one sound for a finish, sleeps when that is over, and can play again", async () => {
    await ready();
    const piece = await speaker.playPiece(GRID);
    expect(piece).not.toBeNull();
    expect(started()).toHaveLength(1);
    expect(Audio.all[0]!.state).toBe("running");
    started()[0]!.onended!();
    await piece!.over;
    expect(Audio.all[0]!.state).toBe("suspended");
    expect(await speaker.playPiece(GRID)).not.toBeNull();
  });

  it("is silent where the browser does not let it sound, and not late", async () => {
    await ready();
    Audio.allows = false;
    const coming = speaker.playPiece(GRID);
    await vi.advanceTimersByTimeAsync(speaker.LATE_MS);
    expect(await coming).toBeNull();
    expect(started()).toHaveLength(0);
  });

  it("is silent where the files are not here, and asks again the next time", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("the line is down")));
    await ready();
    const coming = speaker.playPiece(GRID);
    await vi.advanceTimersByTimeAsync(speaker.LATE_MS);
    expect(await coming).toBeNull();
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response(new Uint8Array(4))),
    );
    await ready();
    expect(await speaker.playPiece(GRID)).not.toBeNull();
  });

  it("stops for good when its output stands still, so nothing of it is heard later", async () => {
    await ready();
    const piece = await speaker.playPiece(GRID);
    Audio.all[0]!.stuck = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(started()[0]!.stoppedAt).not.toBeNull();
    await piece!.over;
  });

  it("does not stop a piece that keeps time", async () => {
    await ready();
    await speaker.playPiece(GRID);
    await vi.advanceTimersByTimeAsync(5000);
    expect(started()[0]!.stoppedAt).toBeNull();
  });

  it("goes in a breath when it is told to stop", async () => {
    await ready();
    const piece = (await speaker.playPiece(GRID))!;
    const now = Audio.all[0]!.currentTime;
    piece.stop();
    expect(started()[0]!.stoppedAt! - now).toBeCloseTo(0.25);
  });

  it("does nothing in a browser with no Web Audio", async () => {
    vi.stubGlobal("AudioContext", undefined);
    expect(await speaker.readySpeaker()).toBe(false);
    expect(await speaker.playPiece(GRID)).toBeNull();
    expect(fetched).toBe(0);
  });
});
