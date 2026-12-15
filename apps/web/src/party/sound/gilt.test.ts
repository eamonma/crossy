import { describe, expect, it } from "vitest";
import { channels, loudestRms, peakOf } from "./dsp";
import type { Sound } from "./dsp";
import { buildGilt, cues, greet, SOUND_NAMES } from "./gilt";
import type { CueCtx, Play } from "./gilt";
import type { Moment } from "./moments";

const SR = 44100;
const built = buildGilt(SR);

/** A cue context with a fixed random source and an open gate, or the real gate's arithmetic. */
function ctx(gate = true): CueCtx {
  const last = new Map<string, number>();
  return {
    rand: () => 0.5,
    gate: gate
      ? (key, gap, at) => {
          const was = last.get(key) ?? -Infinity;
          if (at - was < gap) return false;
          last.set(key, at);
          return true;
        }
      : () => true,
  };
}

const names = (plays: readonly Play[]) => plays.map((p) => p.name);
const key = (over: Partial<Extract<Moment, { k: "key" }>> = {}): Moment => ({
  k: "key",
  i: 3,
  x: 0,
  erase: false,
  over: false,
  words: 0,
  first: false,
  ...over,
});

function fingerprint(s: Sound): number {
  let h = 0;
  for (const ch of channels(s))
    for (let i = 0; i < ch.length; i += 7)
      h = (h * 31 + Math.round((ch[i] as number) * 1e6)) | 0;
  return h;
}

describe("Gilt's sounds", () => {
  it("builds every sound the cues name, and nothing else", () => {
    expect(Object.keys(built).sort()).toEqual([...SOUND_NAMES].sort());
  });

  it("is deterministic: a second build is the same sound to the sample", () => {
    // At a low rate, to keep the test quick: the arithmetic is the same at any rate.
    const once = buildGilt(8000);
    const again = buildGilt(8000);
    for (const name of SOUND_NAMES)
      expect(fingerprint(again[name])).toBe(fingerprint(once[name]));
  });

  it("every sound peaks at -0.9 dBFS (0.9 linear), so a cue's decibels are the only level", () => {
    for (const name of SOUND_NAMES)
      expect(peakOf(built[name]), name).toBeCloseTo(0.9, 5);
  });

  // The loudest 100 ms of each sound in dBFS, measured at 44.1 and 48 kHz, with 1.5 dB of margin
  // either side. The struck tiles are short and sit low; the cup rings; the bell and the swell
  // sustain and sit high. A recipe change that moves one past its band changes the mix, and is
  // heard before it lands.
  const LOUDNESS: Record<string, [number, number]> = {
    tick: [-22.5, -17],
    set: [-21.5, -16.5],
    lift: [-20.5, -16],
    clack: [-19.5, -16.5],
    heavy: [-18.5, -15],
    lid: [-20.5, -17.5],
    blink: [-25, -22],
    cup: [-14, -11],
    bisque: [-18, -15],
    bell: [-11, -7],
    swell: [-7, -4],
  };
  it("each sound's loudest 100 ms sits in its family's stated band", () => {
    for (const name of SOUND_NAMES) {
      const family = name.startsWith("bell_")
        ? "bell"
        : name.replace(/\d+$/, "");
      const band = LOUDNESS[family];
      expect(band, name).toBeDefined();
      const [lo, hi] = band as [number, number];
      const rms = loudestRms(built[name], SR);
      expect(rms, name).toBeGreaterThanOrEqual(lo);
      expect(rms, name).toBeLessThanOrEqual(hi);
    }
  });

  it("the bell keeps nothing bright that lasts: past 300 ms its top sits at least 12 dB under its body", () => {
    // A handbell's energy sits between 1 and 3 kHz; above about 5 kHz it glows, never glitters.
    const bell = built.bell_c6;
    const ch = channels(bell)[0] as Float32Array;
    const from = Math.floor(SR * 0.3);
    let body = 0;
    let top = 0;
    // A crude split: the first difference weights the top octave, the signal itself the body.
    for (let i = from + 1; i < from + SR * 0.2; i++) {
      const v = ch[i] as number;
      const d = v - (ch[i - 1] as number);
      body += v * v;
      top += d * d;
    }
    // The first difference lifts 6 dB an octave; a c6 handbell's modes up to 3 kHz read about
    // 20 dB under the body through it. Glitter above 5 kHz would push it past -12.
    expect(10 * Math.log10(top / body)).toBeLessThan(-12);
  });
});

describe("Gilt's cues", () => {
  it("the finish is the tune that rises and lands home: G C E G, E G, and the high C over middle C", () => {
    const plays = cues({ k: "finish" }, 10, ctx());
    expect(plays[0]?.name).toBe("swell");
    expect(names(plays.slice(1))).toEqual([
      "bell_g4",
      "bell_c5",
      "bell_e5",
      "bell_g5",
      "bell_e5",
      "bell_g5",
      "bell_c6",
      "bell_c5",
    ]);
    // Times are the prototype's, from the moment plus its 20 ms lead.
    expect(plays.slice(1).map((p) => +(p.at - 10).toFixed(3))).toEqual([
      0.02, 0.14, 0.26, 0.38, 0.74, 0.86, 0.98, 0.985,
    ]);
    // The passing notes are damped; the home chord rings.
    expect(plays.at(-1)?.fade).toBeUndefined();
    expect(plays.at(-2)?.fade).toBeUndefined();
    expect(plays[1]?.fade).toBe(0.9);
    // The home note is the loudest bell.
    const loudest = Math.max(...plays.slice(1).map((p) => p.db));
    expect(plays.at(-2)?.db).toBe(loudest);
  });

  it("a passed vote steps down three notes to home, over a ballot set down", () => {
    const plays = cues({ k: "votePass" }, 0, ctx());
    expect(names(plays)).toEqual(["heavy0", "bell_g5", "bell_e5", "bell_c5"]);
  });

  it("the letter that ends a stall lifts three notes and leaves the chord open on G", () => {
    const plays = cues({ k: "wake", eyes: true }, 0, ctx());
    expect(names(plays)).toEqual(["lid", "bell_c5", "bell_e5", "bell_g5"]);
  });

  it("a wake with his eyes held still (Reduce Motion) keeps the tune and drops the lid", () => {
    const plays = cues({ k: "wake", eyes: false }, 0, ctx());
    expect(names(plays)).toEqual(["bell_c5", "bell_e5", "bell_g5"]);
  });

  it("a letter placed is a tile; the room's first is louder", () => {
    const x = ctx();
    const plain = cues(key(), 0, x);
    const first = cues(key({ first: true }), 1, x);
    expect(plain[0]?.name).toMatch(/^tick[0-5]$/);
    expect(first[0]?.name).toMatch(/^tick[0-5]$/);
    expect((first[0]?.db ?? 0) - (plain[0]?.db ?? 0)).toBeCloseTo(5, 9);
  });

  it("a letter that fills a word sets a tile flat; filling two sets a second one after", () => {
    const x = ctx();
    expect(names(cues(key({ words: 1, i: 4 }), 0, x))).toEqual(["set0"]);
    const two = cues(key({ words: 2, i: 4 }), 1, x);
    expect(names(two)).toEqual(["set0", "set1"]);
    expect((two[1]?.at ?? 0) - (two[0]?.at ?? 0)).toBeCloseTo(0.085, 9);
  });

  it("an erase lifts a tile, a letter over someone else's is tile on tile", () => {
    const x = ctx();
    expect(names(cues(key({ erase: true, i: 1 }), 0, x))).toEqual(["lift1"]);
    expect(names(cues(key({ over: true }), 1, x))).toEqual(["clack"]);
  });

  it("density: letters closer than 28 ms make one sound, so a burst never piles up", () => {
    const x = ctx();
    const burst = [0, 0.01, 0.02, 0.027, 0.03, 0.05].map((at) =>
      cues(key(), at, x),
    );
    expect(burst.map((p) => p.length)).toEqual([1, 0, 0, 0, 1, 0]);
  });

  it("a letter's tile sits where its square is across the board", () => {
    const left = cues(key({ x: -1 }), 0, ctx());
    const right = cues(key({ x: 1 }), 0, ctx());
    expect(left[0]?.pan).toBeCloseTo(-0.6, 9);
    expect(right[0]?.pan).toBeCloseTo(0.6, 9);
  });

  it("an arrival sets a cup down; he blinks only when the mark blinks on screen", () => {
    expect(
      names(cues({ k: "arrive", order: 2, blink: true }, 0, ctx())),
    ).toEqual(["heavy0", "cup", "blink"]);
    expect(
      names(cues({ k: "arrive", order: 3, blink: false }, 0, ctx())),
    ).toEqual(["heavy1", "cup"]);
  });

  it("the vote is called with three taps of a spoon on a cup; each ballot is set down", () => {
    const open = cues({ k: "voteOpen" }, 0, ctx());
    expect(names(open)).toEqual(["cup", "cup", "cup"]);
    expect(open.map((p) => p.at)).toEqual([0, 0.21, 0.42]);
    expect(names(cues({ k: "ballot", n: 2 }, 0, ctx()))).toEqual(["heavy0"]);
  });

  it("a check mark is a dull knock of clay, lower for each next mark", () => {
    const a = cues({ k: "mark", x: 0, n: 0 }, 0, ctx());
    const b = cues({ k: "mark", x: 0, n: 3 }, 0, ctx());
    expect(names(a)).toEqual(["bisque"]);
    expect(b[0]?.rate).toBeLessThan(a[0]?.rate ?? 0);
  });

  it("the room going quiet is one small lid, and a leave is a tile lifted", () => {
    expect(names(cues({ k: "doze" }, 0, ctx()))).toEqual(["lid"]);
    expect(names(cues({ k: "leave", order: 1 }, 0, ctx()))).toEqual(["lift0"]);
  });

  it("the greeting when sound comes on is a blink and the gold's middle C", () => {
    expect(names(greet(0))).toEqual(["blink", "bell_c5"]);
  });

  it("every cue names a sound the voice builds", () => {
    const all: Moment[] = [
      { k: "arrive", order: 0, blink: true },
      { k: "leave", order: 0 },
      key(),
      key({ erase: true }),
      key({ over: true }),
      key({ words: 2 }),
      { k: "doze" },
      { k: "wake", eyes: true },
      { k: "voteOpen" },
      { k: "ballot", n: 2 },
      { k: "votePass" },
      { k: "mark", x: 0, n: 0 },
      { k: "finish" },
    ];
    for (const m of all)
      for (const p of cues(m, 0, ctx(false)))
        expect(SOUND_NAMES).toContain(p.name);
  });
});
