import { describe, expect, it, vi } from "vitest";
import { channels, loudestRms, midi, peakOf } from "./dsp";
import type { Sound } from "./dsp";
import {
  arrivalNote,
  ballotNote,
  buildGilt,
  CUP,
  cupNote,
  cues,
  freshHand,
  greet,
  HEAVY,
  PLACES,
  SOUND_NAMES,
  TILE,
  WEIGHTS,
} from "./gilt";
import type { CueCtx, Play, SoundName } from "./gilt";
import type { Moment } from "./moments";

// Synthesis is CPU-bound: a full build takes a few seconds on a shared CI runner, and several
// tests here build again. The default 5 s timeout failed green tests on slow runners.
vi.setConfig({ testTimeout: 30_000 });

const SR = 44100;
const built = buildGilt(SR);

/** A cue context with a fixed random source and an open gate, or the real gate's arithmetic. */
function ctx(gate = true, rand = 0.5): CueCtx {
  const last = new Map<string, number>();
  return {
    rand: () => rand,
    gate: gate
      ? (key, gap, at) => {
          const was = last.get(key) ?? -Infinity;
          if (at - was < gap) return false;
          last.set(key, at);
          return true;
        }
      : () => true,
    hand: freshHand(),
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

// ---- Measuring a pitch ----------------------------------------------------------------------

/** The level of one frequency in a pre-windowed stretch (Goertzel): exact single-bin DFT power. */
function bin(win: Float32Array, hz: number): number {
  const coeff = 2 * Math.cos((2 * Math.PI * hz) / SR);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < win.length; i++) {
    const s0 = (win[i] as number) + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

/** Where a sound rings loudest between `lo` and `hi` hertz: an FFT peak over its Hann-windowed
 * first 0.2 s, then a fine DFT scan around the peak. The study read the same from an FFT. */
function strongest(s: Sound, lo: number, hi: number): number {
  const raw = (channels(s)[0] as Float32Array).slice(0, Math.floor(SR * 0.2));
  const win = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++)
    win[i] =
      (raw[i] as number) *
      (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / raw.length));
  const { freqs, power } = spectrum(win);
  let at = lo;
  let best = -1;
  for (let i = 1; i < freqs.length; i++) {
    const f = freqs[i] as number;
    if (f < lo || f > hi) continue;
    const e = power[i] as number;
    if (e > best) [best, at] = [e, f];
  }
  const near = at;
  best = -1;
  for (
    let hz = Math.max(lo, near - 4);
    hz <= Math.min(hi, near + 4);
    hz += 0.05
  ) {
    const e = bin(win, hz);
    if (e > best) [best, at] = [e, hz];
  }
  return at;
}

const cents = (hz: number, to: number): number => 1200 * Math.log2(hz / to);

/** Cents from a frequency to the nearest note of the bell's scale, C D E G A, in any octave. */
function offScale(hz: number): number {
  const semis = (((12 * Math.log2(hz / midi(60))) % 12) + 12) % 12;
  let best = Infinity;
  for (const step of [0, 2, 4, 7, 9, 12]) {
    const d = semis - step;
    if (Math.abs(d) < Math.abs(best)) best = d;
  }
  return best * 100;
}

/** Radix-2 FFT magnitude-squared spectrum of a mono signal, zero-padded to a power of two. */
function spectrum(x: Float32Array): {
  freqs: Float64Array;
  power: Float64Array;
  n: number;
} {
  let n = 1;
  while (n < x.length) n <<= 1;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i] = x[i] as number;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j] as number;
        const uIm = im[i + j] as number;
        const vRe =
          (re[i + j + len / 2] as number) * curRe -
          (im[i + j + len / 2] as number) * curIm;
        const vIm =
          (re[i + j + len / 2] as number) * curIm +
          (im[i + j + len / 2] as number) * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
  const half = n / 2;
  const freqs = new Float64Array(half + 1);
  const power = new Float64Array(half + 1);
  for (let i = 0; i <= half; i++) {
    freqs[i] = (i * SR) / n;
    power[i] =
      (re[i] as number) * (re[i] as number) +
      (im[i] as number) * (im[i] as number);
  }
  return { freqs, power, n };
}

/** Spectral centroid of a sound in hertz, weighted by power or by magnitude. */
function centroid(s: Sound, mode: "power" | "magnitude" = "power"): number {
  const { freqs, power } = spectrum(channels(s)[0] as Float32Array);
  let num = 0;
  let den = 0;
  for (let i = 1; i < freqs.length; i++) {
    const w =
      mode === "power" ? (power[i] as number) : Math.sqrt(power[i] as number);
    num += (freqs[i] as number) * w;
    den += w;
  }
  return num / den;
}

/** Energy inside [lo, hi] Hz normalized to a 100 ms full-scale reference, in dB. */
function bandDb(s: Sound, lo: number, hi: number): number {
  const { freqs, power, n } = spectrum(channels(s)[0] as Float32Array);
  let e = 0;
  for (let i = 0; i < freqs.length; i++) {
    const f = freqs[i] as number;
    if (f >= lo && f <= hi) {
      const side = i === 0 || i === freqs.length - 1 ? 1 : 2;
      e += side * (power[i] as number);
    }
  }
  return 10 * Math.log10(e / n / (SR * 0.1) + 1e-18);
}

/** Where each sound rings, measured once: a rung sound is heard at this times its cue's rate. */
const rings = new Map<SoundName, number>();
function ringOf(name: SoundName, lo: number, hi: number): number {
  const known = rings.get(name);
  if (known !== undefined) return known;
  const hz = strongest(built[name], lo, hi);
  rings.set(name, hz);
  return hz;
}
const heavyHz = (name: SoundName) => ringOf(name, 700, 2000);
const cupHz = () => ringOf("cup", 800, 3000);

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
    strike: [-23, -18],
    set: [-21.5, -16.5],
    bloom: [-12, -9],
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
        : name.startsWith("strike_")
          ? "strike"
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

describe("one key: everything that rings sits on the bell's scale, C D E G A", () => {
  it.each([
    ["cup", 800, 3000],
    ["heavy0", 700, 2000],
    ["heavy1", 700, 2000],
    ["bisque", 300, 800],
    ["set0", 1500, 3200],
    ["set1", 1500, 3200],
    ["clack", 1500, 4000],
  ] as const)("%s rings within 10 cents of a scale note", (name, lo, hi) => {
    expect(Math.abs(offScale(ringOf(name, lo, hi)))).toBeLessThan(10);
  });

  it("calls the vote on G, the note the carried phrase starts from, not F sharp", () => {
    expect(Math.abs(cents(cupHz(), midi(91)))).toBeLessThan(5);
    const taps = cues({ k: "voteOpen" }, 0, ctx());
    for (const p of taps)
      expect(Math.abs(cents(cupHz() * (p.rate ?? 1), midi(91)))).toBeLessThan(
        10,
      );
  });

  it("carries the vote over a ballot on G: G E C answers the G that asked", () => {
    const [knock] = cues({ k: "votePass" }, 0, ctx());
    expect(knock?.name).toBe("heavy0");
    expect(
      Math.abs(cents(heavyHz("heavy0") * (knock?.rate ?? 1), midi(79))),
    ).toBeLessThan(5);
  });

  it("seats people up the scale, C D E G A, and wraps for a sixth", () => {
    expect([0, 1, 2, 3, 4, 5].map(arrivalNote)).toEqual([
      84, 86, 88, 91, 93, 84,
    ]);
    for (let order = 0; order < 6; order++) {
      const [tile, cup] = cues({ k: "arrive", order, blink: false }, 0, ctx());
      const tileHz = heavyHz(tile?.name as SoundName) * (tile?.rate ?? 1);
      const cupAt = cupHz() * (cup?.rate ?? 1);
      expect(
        Math.abs(cents(tileHz, midi(arrivalNote(order)))),
        `${order}`,
      ).toBeLessThan(5);
      expect(
        Math.abs(cents(cupAt, midi(cupNote(order)))),
        `${order}`,
      ).toBeLessThan(5);
    }
  });

  it("rings each arrival's cup on its tile's note or a fourth or fifth over it, never a step away", () => {
    for (let o = 0; o < 5; o++)
      expect([0, 5, 7]).toContain(cupNote(o) - arrivalNote(o));
  });

  it("steps the ballots up the scale, D E G A, toward the phrase that carries the vote", () => {
    expect([2, 3, 4, 5, 6].map(ballotNote)).toEqual([86, 88, 91, 93, 93]);
    for (const n of [2, 3, 4, 5]) {
      const [p] = cues({ k: "ballot", n }, 0, ctx());
      const hz = heavyHz(p?.name as SoundName) * (p?.rate ?? 1);
      expect(Math.abs(cents(hz, midi(ballotNote(n)))), `${n}`).toBeLessThan(5);
    }
  });

  it("marks every square with the same knock: no falling line under the vote", () => {
    const marks = [0, 1, 2, 3, 9].map((n) =>
      cues({ k: "mark", x: 0, n }, 0, ctx()),
    );
    for (const [p] of marks) {
      expect(p?.name).toBe("bisque");
      expect(p?.rate).toBeUndefined();
    }
    expect(Math.abs(cents(ringOf("bisque", 300, 800), midi(72)))).toBeLessThan(
      5,
    );
  });

  it("a word's last tile rocks flat at one pitch: the same tile, no rate", () => {
    const two = cues(key({ words: 2, i: 4 }), 0, ctx());
    const tiles = two.filter((p) => p.name.startsWith("set"));
    expect(tiles).toHaveLength(2);
    for (const p of tiles) expect(p.rate).toBeUndefined();
    expect(Math.abs(cents(ringOf("set0", 1500, 3200), TILE))).toBeLessThan(10);
  });

  it("a filled word adds a warm 250 to 400 ms harmonic bloom on C6 peaking in -14 to -12 dBFS", () => {
    const one = cues(key({ words: 1, i: 4 }), 0, ctx());
    const bloomPlay = one.find((p) => p.name === "bloom");
    expect(bloomPlay).toBeDefined();
    const s = built.bloom;
    expect(s).toBeDefined();
    const seconds = (channels(s)[0] as Float32Array).length / SR;
    expect(seconds).toBeGreaterThanOrEqual(0.25);
    expect(seconds).toBeLessThanOrEqual(0.4);
    const hz = ringOf("bloom", 700, 1500) * (bloomPlay?.rate ?? 1);
    expect(Math.abs(cents(hz, midi(84)))).toBeLessThan(10);
    expect(Math.abs(offScale(hz))).toBeLessThan(10);
    const peakDb = 20 * Math.log10(peakOf(s)) + (bloomPlay?.db ?? 0);
    expect(peakDb).toBeGreaterThanOrEqual(-14);
    expect(peakDb).toBeLessThanOrEqual(-12);
  });

  it("two words filled at once lift cleanly across two in-key notes (C6 then G6)", () => {
    const two = cues(key({ words: 2, i: 4 }), 0, ctx());
    const blooms = two.filter((p) => p.name === "bloom");
    expect(blooms).toHaveLength(2);
    const baseHz = ringOf("bloom", 700, 1500);
    const firstHz = baseHz * (blooms[0]?.rate ?? 1);
    const secondHz = baseHz * (blooms[1]?.rate ?? 1);
    expect(Math.abs(cents(firstHz, midi(84)))).toBeLessThan(10);
    expect(Math.abs(cents(secondHz, midi(91)))).toBeLessThan(10);
    expect(Math.abs(offScale(firstHz))).toBeLessThan(10);
    expect(Math.abs(offScale(secondHz))).toBeLessThan(10);
    const baseSeconds = (channels(built.bloom)[0] as Float32Array).length / SR;
    for (const p of blooms) {
      const peakDb = 20 * Math.log10(peakOf(built.bloom)) + p.db;
      expect(peakDb).toBeGreaterThanOrEqual(-14);
      expect(peakDb).toBeLessThanOrEqual(-12);
      const dur = baseSeconds / (p.rate ?? 1);
      expect(dur).toBeGreaterThanOrEqual(0.25);
      expect(dur).toBeLessThanOrEqual(0.4);
    }
  });

  it("puts the tiles where the study tunes them: the letter on C, the heavy tile an octave under, the cup on G", () => {
    expect(TILE).toBeCloseTo(midi(96), 9);
    expect(HEAVY).toBeCloseTo(midi(84), 9);
    expect(CUP).toBeCloseTo(midi(91), 9);
  });
});

describe("less: what does not sound", () => {
  it("lets a person leave in silence", () => {
    expect(cues({ k: "leave", order: 1 }, 0, ctx())).toEqual([]);
  });

  it("lets the room go quiet in silence", () => {
    expect(cues({ k: "doze" }, 0, ctx())).toEqual([]);
  });

  it("sounds a run of erasures once", () => {
    const x = ctx();
    const run = [0, 0.15, 0.3, 0.45, 0.6, 0.75].flatMap((at, i) =>
      cues(key({ erase: true, i }), at, x),
    );
    expect(names(run)).toEqual(["lift0"]);
  });

  it("sounds an erasure again once the hand has rested", () => {
    const x = ctx();
    const two = [0, 3].flatMap((at, i) => cues(key({ erase: true, i }), at, x));
    expect(names(two)).toEqual(["lift0", "lift1"]);
  });

  it("keeps the finish tune free of any lid: his eyes opening inside it make no sound", () => {
    expect(names(cues({ k: "finish" }, 0, ctx()))).not.toContain("lid");
  });
});

describe("letters by a hand: one tile on C, struck in five places with three weights", () => {
  const strikes = SOUND_NAMES.filter((n) => n.startsWith("strike_"));

  it("has fifteen strikes, every place at every weight, and no tile of another size", () => {
    expect(PLACES).toHaveLength(5);
    expect(WEIGHTS).toHaveLength(3);
    expect(strikes).toHaveLength(15);
    for (let p = 0; p < 5; p++)
      for (let w = 0; w < 3; w++) expect(strikes).toContain(`strike_${p}_${w}`);
    expect(SOUND_NAMES.some((n) => n.startsWith("tick"))).toBe(false);
  });

  it("rings every strike at the tile's one pitch, C, to within 10 cents", () => {
    for (const name of strikes)
      expect(
        Math.abs(cents(ringOf(name, 1500, 3200), midi(96))),
        name,
      ).toBeLessThan(10);
  });

  it("makes a firmer strike brighter, as a shorter contact is", () => {
    // Brightness as the first difference's energy against the signal's, as the bell's test reads
    // its top: a strike that drives the high modes harder reads higher.
    const bright = (name: SoundName): number => {
      const ch = channels(built[name])[0] as Float32Array;
      let body = 0;
      let top = 0;
      for (let i = 1; i < ch.length; i++) {
        const v = ch[i] as number;
        const d = v - (ch[i - 1] as number);
        body += v * v;
        top += d * d;
      }
      return 10 * Math.log10(top / body);
    };
    for (let p = 0; p < 5; p++)
      expect(
        bright(`strike_${p}_2` as SoundName),
        `place ${p}`,
      ).toBeGreaterThan(bright(`strike_${p}_0` as SoundName) + 0.3);
  });

  it("sets the letter that starts a run down firmly, then the rest fall light and lighter in twos, never twice in one place", () => {
    const x = ctx();
    const run = [0, 0.2, 0.4, 0.6].map((at, i) => cues(key({ i }), at, x)[0]);
    // A fixed random source of 0.5 picks the middle place, moved on when it would repeat.
    expect(run.map((p) => p?.name)).toEqual([
      "strike_2_2",
      "strike_3_0",
      "strike_2_1",
      "strike_3_0",
    ]);
    // Weights are -12.5, -19 and -16 dB, each with up to 1.2 dB of a hand's unevenness.
    [-11.9, -18.4, -15.4].forEach((db, i) =>
      expect(run[i]?.db).toBeCloseTo(db, 9),
    );
    // After a rest the next letter starts a run again.
    expect(cues(key({ i: 9 }), 2, x)[0]?.name).toMatch(/^strike_\d_2$/);
  });

  it("sets the room's first letter down firmly even mid-run", () => {
    const x = ctx();
    cues(key({ i: 0 }), 0, x);
    expect(cues(key({ i: 1, first: true }), 0.2, x)[0]?.name).toMatch(
      /^strike_\d_2$/,
    );
  });

  it("lets the odd light letter fall the other way", () => {
    // A random source under a quarter flips a light letter's weight.
    const x = ctx(true, 0.1);
    cues(key({ i: 0 }), 0, x);
    expect(cues(key({ i: 1 }), 0.2, x)[0]?.name).toBe("strike_1_1");
  });

  it("over a night, uses every place and every weight, and never strikes one place twice running", () => {
    let s = 7;
    const x: CueCtx = {
      ...ctx(),
      rand: () => (s = (s * 16807) % 2147483647) / 2147483647,
    };
    // Runs of seven letters 0.3 s apart, with a rest of 2 s before each run.
    let t = 0;
    const played = Array.from({ length: 60 }, (_, i) => {
      t += i % 7 === 0 ? 2 : 0.3;
      return cues(key({ i }), t, x);
    }).flat();
    const at = played.map((p) => /^strike_(\d)_(\d)$/.exec(p.name));
    expect(at.every((m) => m !== null)).toBe(true);
    const places = at.map((m) => Number(m?.[1]));
    const weights = at.map((m) => Number(m?.[2]));
    expect(new Set(places).size).toBe(5);
    expect(new Set(weights).size).toBe(3);
    for (let i = 1; i < places.length; i++)
      expect(places[i]).not.toBe(places[i - 1]);
  });

  it("a burst thickens and barely grows: twelve letters a second are each about 5 dB softer than a few", () => {
    const base = [-19, -16, -12.5];
    const thinning = (perSecond: number): number => {
      const x = ctx();
      let last: Play | undefined;
      for (let i = 0; i < perSecond * 2; i++)
        last = cues(key({ i }), 0.5 + i / perSecond, x)[0];
      const w = Number(/_(\d)$/.exec(last?.name ?? "")?.[1]);
      return (last?.db ?? 0) - (base[w] as number) - 0.6;
    };
    expect(thinning(2.5)).toBeCloseTo(0, 9);
    const twelve = thinning(12);
    expect(twelve).toBeLessThan(-4.5);
    expect(twelve).toBeGreaterThan(-5.2);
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

  it("the finish is bit-identical to before: same cue schedule and same buffers", () => {
    const plays = cues({ k: "finish" }, 10, ctx());
    const t0 = 10 + 0.02;
    expect(plays).toEqual([
      { name: "swell", at: 10, db: -15, room: -10 },
      {
        name: "bell_g4",
        at: t0 + 0,
        db: -11,
        room: -8,
        fadeAt: 0.5,
        fade: 0.9,
      },
      {
        name: "bell_c5",
        at: t0 + 0.12,
        db: -10,
        room: -8,
        fadeAt: 0.5,
        fade: 0.9,
      },
      {
        name: "bell_e5",
        at: t0 + 0.24,
        db: -9.5,
        room: -8,
        fadeAt: 0.5,
        fade: 0.9,
      },
      {
        name: "bell_g5",
        at: t0 + 0.36,
        db: -7.5,
        room: -8,
        fadeAt: 0.62,
        fade: 0.9,
      },
      {
        name: "bell_e5",
        at: t0 + 0.72,
        db: -11,
        room: -8,
        fadeAt: 0.3,
        fade: 0.9,
      },
      {
        name: "bell_g5",
        at: t0 + 0.84,
        db: -9,
        room: -8,
        fadeAt: 0.3,
        fade: 0.9,
      },
      { name: "bell_c6", at: t0 + 0.96, db: -5, room: -8 },
      { name: "bell_c5", at: t0 + 0.965, db: -8, room: -8 },
    ]);
    expect(fingerprint(built.swell)).toBe(174588649);
    expect(fingerprint(built.bell_g4)).toBe(1973305354);
    expect(fingerprint(built.bell_c5)).toBe(-849164193);
    expect(fingerprint(built.bell_e5)).toBe(-822454061);
    expect(fingerprint(built.bell_g5)).toBe(62020241);
    expect(fingerprint(built.bell_c6)).toBe(624728951);
  });

  it("a passed vote steps down three notes to home, over a ballot set down, 2 to 3 dB below its prior level", () => {
    const plays = cues({ k: "votePass" }, 0, ctx());
    expect(names(plays)).toEqual(["heavy0", "bell_g5", "bell_e5", "bell_c5"]);
    // Prior levels were -6 dB for the ballot knock and -13, -12, -8 dB for the carried bells.
    const prior = [-6, -13, -12, -8];
    plays.forEach((p, i) => {
      const drop = (prior[i] as number) - p.db;
      expect(drop, p.name).toBeGreaterThanOrEqual(2);
      expect(drop, p.name).toBeLessThanOrEqual(3);
    });
  });

  it("the letter that ends a stall lifts three notes and leaves the chord open on G", () => {
    const plays = cues({ k: "wake", eyes: true }, 0, ctx());
    expect(names(plays)).toEqual(["lid", "bell_c5", "bell_e5", "bell_g5"]);
  });

  it("a wake with his eyes held still (Reduce Motion) keeps the tune and drops the lid", () => {
    const plays = cues({ k: "wake", eyes: false }, 0, ctx());
    expect(names(plays)).toEqual(["bell_c5", "bell_e5", "bell_g5"]);
  });

  it("a letter that fills a word sets a tile flat with a bloom; filling two sets a second tile and lifted bloom after", () => {
    const x = ctx();
    expect(names(cues(key({ words: 1, i: 4 }), 0, x))).toEqual([
      "set0",
      "bloom",
    ]);
    const two = cues(key({ words: 2, i: 4 }), 1, x);
    expect(names(two)).toEqual(["set0", "bloom", "set1", "bloom"]);
    expect((two[2]?.at ?? 0) - (two[0]?.at ?? 0)).toBeCloseTo(0.085, 9);
    expect((two[3]?.at ?? 0) - (two[1]?.at ?? 0)).toBeCloseTo(0.085, 9);
  });

  it("an erase lifts a tile softly in the 1.2 to 2 kHz band; an over-write carries mid-band body", () => {
    const x = ctx();
    const erase = cues(key({ erase: true, i: 1 }), 0, x);
    expect(names(erase)).toEqual(["lift1"]);
    expect(erase[0]?.db).toBeLessThanOrEqual(-20);
    for (const name of ["lift0", "lift1"] as const) {
      for (const mode of ["power", "magnitude"] as const) {
        const c = centroid(built[name], mode);
        expect(c, `${name} ${mode}`).toBeGreaterThanOrEqual(1200);
        expect(c, `${name} ${mode}`).toBeLessThanOrEqual(2000);
      }
    }
    expect(names(cues(key({ over: true }), 1, x))).toEqual(["clack"]);
    // Prior clack sat at -42.85 dB in 300-2000 Hz and -44.05 dB in 500-2000 Hz (high band -19.00 dB).
    const midWide = bandDb(built.clack, 300, 2000);
    const midCore = bandDb(built.clack, 500, 2000);
    const high = bandDb(built.clack, 2000, 8000);
    expect(midWide - -42.85).toBeGreaterThanOrEqual(2.5);
    expect(midWide - -42.85).toBeLessThanOrEqual(3.5);
    expect(midCore - -44.05).toBeGreaterThanOrEqual(2.5);
    expect(midCore - -44.05).toBeLessThanOrEqual(3.5);
    expect(Math.abs(high - -19.0)).toBeLessThan(0.5);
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

  it("the vote is called with three taps of a spoon on a cup, 2 to 3 dB below its prior level; each ballot is set down", () => {
    const open = cues({ k: "voteOpen" }, 0, ctx());
    expect(names(open)).toEqual(["cup", "cup", "cup"]);
    expect(open.map((p) => p.at)).toEqual([0, 0.21, 0.42]);
    // Prior taps were -8, -7, -6 dB.
    [-8, -7, -6].forEach((was, i) => {
      const drop = was - (open[i]?.db ?? 0);
      expect(drop, `tap ${i}`).toBeGreaterThanOrEqual(2);
      expect(drop, `tap ${i}`).toBeLessThanOrEqual(3);
    });
    expect(names(cues({ k: "ballot", n: 2 }, 0, ctx()))).toEqual(["heavy0"]);
  });

  it("the room going quiet schedules nothing", () => {
    expect(cues({ k: "doze" }, 0, ctx())).toEqual([]);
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
