// Sound made from arithmetic: every sound the party TV plays (party/sound) and every sound of a show that a
// puzzle ends with (art/ending/sound) is computed with this into plain sample arrays, then handed to Web Audio as a buffer. No audio files, no network. Pure: a sample rate
// and numbers in, samples out, so the same recipes render in a browser, in a worker and in a test.
//
// The arithmetic is the sound prototype's, operation for operation, so a sound built here is the
// prototype's sound to the last sample. Change a recipe only by ear and by measurement.

export type Mono = Float32Array;
export interface Stereo {
  l: Mono;
  r: Mono;
}
export type Sound = Mono | Stereo;

const TAU = Math.PI * 2;

export const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);

/** A seeded random source (mulberry32), so every build of a sound is the same sound. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const blank = (sr: number, seconds: number): Mono =>
  new Float32Array(Math.max(1, Math.ceil(sr * seconds)));

export const isStereo = (s: Sound): s is Stereo => !(s instanceof Float32Array);

// ---- Partials: the modes of a struck thing ------------------------------------------------

export interface Partial {
  /** Hertz. */
  f: number;
  /** Linear amplitude. */
  a: number;
  /** Seconds to fall 60 dB. */
  t60: number;
  /** Seconds of rise; a struck thing has almost none. */
  attack?: number;
  /** Start, in seconds. */
  at?: number;
  /** Start phase, radians. */
  phase?: number;
}

/** Add decaying sines to a buffer. */
export function ring(
  out: Mono,
  sr: number,
  partials: readonly Partial[],
): Mono {
  for (const p of partials) {
    if (p.f >= sr * 0.47) continue;
    const start = Math.floor((p.at ?? 0) * sr);
    const attack = Math.max(1 / sr, p.attack ?? 0.0004);
    const k = 6.908 / p.t60;
    const w = (TAU * p.f) / sr;
    const ph = p.phase ?? 0;
    for (let i = start; i < out.length; i++) {
      const n = i - start;
      const t = n / sr;
      const decay = Math.exp(-k * t);
      if (decay < 1e-5) break;
      const rise = 1 - Math.exp(-t / attack);
      out[i] = (out[i] as number) + p.a * rise * decay * Math.sin(w * n + ph);
    }
  }
  return out;
}

// ---- Noise and filters --------------------------------------------------------------------

export function noise(sr: number, seconds: number, rand: () => number): Mono {
  const out = blank(sr, seconds);
  for (let i = 0; i < out.length; i++) out[i] = rand() * 2 - 1;
  return out;
}

export type FilterKind = "lowpass" | "highpass" | "bandpass";

/** One biquad (the Audio EQ Cookbook's), run over a copy. */
export function filter(
  input: Mono,
  sr: number,
  kind: FilterKind,
  f: number,
  q = 0.707,
): Mono {
  const w0 = (TAU * Math.min(f, sr * 0.45)) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  let b0: number;
  let b1: number;
  let b2: number;
  if (kind === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (kind === "highpass") {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i] as number;
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** Multiply by an envelope: a rise, then an exponential fall. */
export function shape(
  input: Mono,
  sr: number,
  attack: number,
  t60: number,
): Mono {
  const out = new Float32Array(input.length);
  const k = 6.908 / t60;
  for (let i = 0; i < input.length; i++) {
    const t = i / sr;
    const rise = attack <= 0 ? 1 : Math.min(1, t / attack);
    out[i] = (input[i] as number) * rise * Math.exp(-k * t);
  }
  return out;
}

/** A filtered, shaped breath of noise: the contact in an impact, a mallet's felt. */
export function puff(
  sr: number,
  rand: () => number,
  o: {
    seconds: number;
    t60: number;
    attack?: number;
    hp?: number;
    lp?: number;
    bp?: readonly [number, number];
  },
): Mono {
  let n = noise(sr, o.seconds, rand);
  if (o.bp) n = filter(n, sr, "bandpass", o.bp[0], o.bp[1]);
  if (o.hp) n = filter(n, sr, "highpass", o.hp);
  if (o.lp) n = filter(n, sr, "lowpass", o.lp);
  return shape(n, sr, o.attack ?? 0, o.t60);
}

// ---- Assembly -----------------------------------------------------------------------------

export function mixInto(
  out: Mono,
  src: Mono,
  sr: number,
  at = 0,
  gain = 1,
): Mono {
  const start = Math.floor(at * sr);
  const n = Math.min(src.length, out.length - start);
  for (let i = 0; i < n; i++)
    out[start + i] = (out[start + i] as number) + (src[i] as number) * gain;
  return out;
}

export const channels = (s: Sound): Mono[] => (isStereo(s) ? [s.l, s.r] : [s]);

export function peakOf(s: Sound): number {
  let peak = 0;
  for (const ch of channels(s))
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i] as number);
      if (v > peak) peak = v;
    }
  return peak;
}

/** Scale to a peak, fade the last few milliseconds to nothing, and trim trailing silence. */
export function finish<T extends Sound>(s: T, sr: number, peak = 0.9): T {
  const chans = channels(s);
  const first = chans[0] as Mono;
  const now = peakOf(s);
  const g = now > 0 ? peak / now : 1;
  let last = 0;
  for (const ch of chans)
    for (let i = ch.length - 1; i > last; i--)
      if (Math.abs(ch[i] as number) * g > 0.0004) {
        last = i;
        break;
      }
  const end = Math.min(first.length, last + Math.floor(sr * 0.02));
  const fade = Math.min(end, Math.floor(sr * 0.012));
  const cut = (ch: Mono): Mono => {
    const out = ch.slice(0, end);
    for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) * g;
    for (let i = 0; i < fade; i++)
      out[end - 1 - i] = (out[end - 1 - i] as number) * (i / fade);
    return out;
  };
  const done: Sound = isStereo(s) ? { l: cut(s.l), r: cut(s.r) } : cut(first);
  return done as T;
}

/** The loudness of a sound's loudest stretch: the RMS of its loudest `windowSeconds`, both ears
 * averaged, in dB below full scale. How the voice's levels are pinned in its tests. */
export function loudestRms(s: Sound, sr: number, windowSeconds = 0.1): number {
  const chans = channels(s);
  const len = (chans[0] as Mono).length;
  const win = Math.max(1, Math.min(len, Math.floor(sr * windowSeconds)));
  let best = 0;
  for (let i = 0; i + win <= len; i += Math.max(1, Math.floor(win / 4))) {
    let sum = 0;
    for (const ch of chans)
      for (let j = i; j < i + win; j++) sum += (ch[j] as number) ** 2;
    best = Math.max(best, sum / (win * chans.length));
  }
  return 10 * Math.log10(best + 1e-12);
}

/** An impulse response for a room: a short pre-delay, a few early reflections, and a tail of
 * noise that darkens as it dies. */
export function roomResponse(
  sr: number,
  o: { t60: number; lp: number; preDelay: number; early: number; seed: number },
): Stereo {
  const seconds = o.t60 * 1.15 + o.preDelay;
  const make = (seed: number): Mono => {
    const rand = rng(seed);
    const tail = blank(sr, seconds);
    const k = 6.908 / o.t60;
    const pre = Math.floor(o.preDelay * sr);
    for (let i = pre; i < tail.length; i++) {
      const t = (i - pre) / sr;
      // Density builds over the first 40 ms, the way a room's does.
      const build = Math.min(1, t / 0.04);
      tail[i] = (rand() * 2 - 1) * Math.exp(-k * t) * build;
    }
    for (let e = 0; e < 6; e++) {
      const at = pre + Math.floor((0.004 + rand() * 0.03) * sr);
      if (at < tail.length)
        tail[at] = (tail[at] as number) + (rand() > 0.5 ? 1 : -1) * o.early;
    }
    // Brighter early, darker late: a crossfade between two lowpasses.
    const dark = filter(tail, sr, "lowpass", o.lp * 0.55);
    const bright = filter(tail, sr, "lowpass", o.lp);
    const out = new Float32Array(tail.length);
    for (let i = 0; i < out.length; i++) {
      const x = Math.min(1, i / sr / (o.t60 * 0.5));
      out[i] = (bright[i] as number) * (1 - x) + (dark[i] as number) * x;
    }
    return filter(out, sr, "highpass", 180);
  };
  const l = make(o.seed);
  const r = make(o.seed + 7919);
  // An impulse response wants unit energy, not unit peak.
  let energy = 0;
  for (let i = 0; i < l.length; i++) energy += (l[i] as number) ** 2;
  const g = 1 / Math.sqrt(energy || 1);
  for (let i = 0; i < l.length; i++) {
    l[i] = (l[i] as number) * g;
    r[i] = (r[i] as number) * g;
  }
  return { l, r };
}
