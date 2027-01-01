// What the piece is made with: recorded notes read and tuned, a modeled room, and a mixer. Sound is stereo,
// 48 kHz. Everything random is seeded, so a sound made twice is the same sound twice.
import { execFileSync } from "node:child_process";

export const SR = 48000;
const TAU = Math.PI * 2;

export type Ear = Float64Array;
export interface Sound {
  readonly l: Ear;
  readonly r: Ear;
}

export const hz = (note: number): number => 440 * 2 ** ((note - 69) / 12);
export const db = (d: number): number => 10 ** (d / 20);

const samples = (seconds: number): number => Math.round(seconds * SR);
export const silence = (seconds: number): Sound => ({
  l: new Float64Array(samples(seconds)),
  r: new Float64Array(samples(seconds)),
});
export const each = (s: Sound, f: (x: Ear) => Ear): Sound => ({
  l: f(s.l),
  r: f(s.r),
});

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- The Fourier transform, and convolution with it ---------------------------------------------

export function fft(re: Ear, im: Ear, back = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((back ? 1 : -1) * TAU) / len;
    const half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(a * k);
      const s = Math.sin(a * k);
      for (let p = k; p < n; p += len) {
        const q = p + half;
        const x = re[q]! * c - im[q]! * s;
        const y = re[q]! * s + im[q]! * c;
        re[q] = re[p]! - x;
        im[q] = im[p]! - y;
        re[p]! += x;
        im[p]! += y;
      }
    }
  }
  if (back)
    for (let i = 0; i < n; i++) {
      re[i]! /= n;
      im[i]! /= n;
    }
}

function convolve(x: Ear, h: Ear): Ear {
  let n = 1;
  while (n < x.length + h.length) n <<= 1;
  const [ar, ai, br, bi] = [0, 0, 0, 0].map(() => new Float64Array(n)) as [
    Ear,
    Ear,
    Ear,
    Ear,
  ];
  ar.set(x);
  br.set(h);
  fft(ar, ai);
  fft(br, bi);
  for (let i = 0; i < n; i++) {
    const re = ar[i]! * br[i]! - ai[i]! * bi[i]!;
    ai[i] = ar[i]! * bi[i]! + ai[i]! * br[i]!;
    ar[i] = re;
  }
  fft(ar, ai, true);
  return ar;
}

// ---- Filters (the Audio EQ Cookbook's biquads) --------------------------------------------------

export function filtered(
  x: Ear,
  kind: "low" | "high" | "band",
  f: number,
  q = 0.707,
): Ear {
  const w = (TAU * f) / SR;
  const c = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  const b = {
    low: [(1 - c) / 2, 1 - c],
    high: [(1 + c) / 2, -(1 + c)],
    band: [al, 0],
  }[kind] as [number, number];
  return run(
    x,
    [b[0], b[1], kind === "band" ? -al : b[0]],
    [1 + al, -2 * c, 1 - al],
  );
}
type Three = readonly [number, number, number];
function run(x: Ear, b: Three, a: Three): Ear {
  const y = new Float64Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v =
      (b[0] * x[i]! + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2) / a[0];
    x2 = x1;
    x1 = x[i]!;
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

// ---- Loudness (ITU-R BS.1770 at 48 kHz) ---------------------------------------------------------

const weigh = (x: Ear): Ear =>
  run(
    run(
      x,
      [1.53512485958697, -2.69169618940638, 1.19839281085285],
      [1, -1.69065929318241, 0.73248077421585],
    ),
    [1, -2, 1],
    [1, -1.99004745483398, 0.99007225036621],
  );
/** LUFS of the loudest `window` seconds. */
export function loudest(s: Sound, window = 0.4): number {
  const [l, r] = [weigh(s.l), weigh(s.r)];
  const w = Math.min(samples(window), l.length);
  let [sum, best] = [0, 0];
  for (let i = 0; i < l.length; i++) {
    sum += l[i]! ** 2 + r[i]! ** 2;
    if (i >= w) sum -= l[i - w]! ** 2 + r[i - w]! ** 2;
    if (i >= w - 1) best = Math.max(best, sum);
  }
  return -0.691 + 10 * Math.log10(best / w + 1e-15);
}

// ---- Recorded notes -----------------------------------------------------------------------------

/** A file of sound, whole. */
export function decoded(path: string): Sound {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", `${SR}`, "-"],
    { maxBuffer: 1 << 29 },
  );
  const f = new Float32Array(
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
  );
  const ear = (side: number): Ear =>
    Float64Array.from({ length: f.length >> 1 }, (_, i) => f[2 * i + side]!);
  return { l: ear(0), r: ear(1) };
}
/** A recording from just before its first sound. */
function recording(path: string): Sound {
  const s = decoded(path);
  const at = (i: number): number =>
    Math.max(Math.abs(s.l[i]!), Math.abs(s.r[i]!));
  let top = 0;
  for (let i = 0; i < s.l.length; i++) top = Math.max(top, at(i));
  let first = 0;
  while (at(first) < top * 0.02) first++;
  return each(s, (x) => x.subarray(Math.max(0, first - samples(0.002))));
}

/** The strongest frequency close to `near`. */
function pitchNear(s: Sound, near: number): number {
  const n = 1 << 17;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const a = samples(0.06);
  const len = Math.min(samples(1.2), s.l.length - a, n);
  for (let i = 0; i < len; i++)
    re[i] =
      (s.l[a + i]! + s.r[a + i]!) *
      (0.5 - 0.5 * Math.cos((TAU * i) / (len - 1)));
  fft(re, im);
  const size = (k: number): number => Math.hypot(re[k]!, im[k]!);
  const bin = (f: number): number => (f * n) / SR;
  let [best, at] = [0, 0];
  for (
    let k = Math.floor(bin(near * 2 ** (-90 / 1200)));
    k <= Math.ceil(bin(near * 2 ** (90 / 1200)));
    k++
  )
    if (size(k) > best) [best, at] = [size(k), k];
  const [p, q, r] = [at - 1, at, at + 1].map((k) =>
    Math.log(size(k) + 1e-12),
  ) as [number, number, number];
  return ((at + (p - r) / (2 * (p - 2 * q + r))) * SR) / n;
}

/** Played faster or slower by `rate`, with a windowed sinc so nothing folds back. */
function resample(x: Ear, rate: number): Ear {
  const out = new Float64Array(Math.floor(x.length / rate));
  const cut = Math.min(1, 1 / rate);
  const R = 16;
  for (let i = 0; i < out.length; i++) {
    const p = i * rate;
    let v = 0;
    for (
      let k = Math.max(0, Math.ceil(p - R));
      k <= p + R && k < x.length;
      k++
    ) {
      const d = p - k;
      const u = d * cut;
      const sinc =
        Math.abs(u) < 1e-9 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
      v += x[k]! * cut * sinc * (0.5 + 0.5 * Math.cos((Math.PI * d) / (R + 1)));
    }
    out[i] = v;
  }
  return out;
}

/** `note`, from a recording of `from`: tuned, and brought to one loudness, so the score alone says what is loud. */
export function tuned(path: string, from: number, note: number): Sound {
  const s = recording(path);
  // By the octave over it, which is steadier on a piano than the note itself.
  const rate = hz(note) / (pitchNear(s, hz(from) * 2) / 2);
  const t = each(s, (x) => resample(x.subarray(0, samples(7 * rate)), rate));
  const g = db(-20 - loudest(t, 0.2));
  return each(t, (x) => x.map((v) => v * g));
}

// ---- The mixer ----------------------------------------------------------------------------------

/** Add `s` into `out` at a time, by so much in each ear. */
export function add(
  out: Sound,
  s: Sound,
  at: number,
  left = 1,
  right = left,
): void {
  const start = samples(at);
  for (const [to, from, gain] of [
    [out.l, s.l, left],
    [out.r, s.r, right],
  ] as const)
    for (let i = 0; i < from.length && start + i < to.length; i++)
      to[start + i]! += from[i]! * gain;
}

/** A note with a hand laid on it after `hold`, gone in `release`, under felt. */
export function felted(
  s: Sound,
  { hold = Infinity, release = 0.45 } = {},
): Sound {
  return each(s, (x0) => {
    const last = Math.min(x0.length, Math.round((hold + release * 1.6) * SR));
    const x = x0.slice(0, last);
    for (let i = 0; i < last; i++) {
      const t = i / SR;
      const g = t > hold ? Math.exp((-4.6 * (t - hold)) / release) : 1;
      x[i]! *= g * Math.min(1, (last - i) / (0.02 * SR));
    }
    return filtered(x, "low", 4200, 0.6);
  });
}

/** What a chamber with a wooden floor answers to one clap: the first bounces off its six walls (found by mirroring
 * the source in them), then a tail whose highs die before its lows, as air and wood do. */
export function chamber(): Sound {
  const [W, D, H] = [7, 11, 5] as const;
  const t60 = 1.15;
  const damp = 0.55;
  const pre = 0.008;
  const src = [W * 0.42, D * 0.3, H * 0.4] as const;
  const rand = rng(22);
  const n = Math.ceil((t60 * 1.2 + pre + 0.05) * SR);
  const mirror = (v: number, L: number, k: number): number =>
    k % 2 ? L * (k + 1) - v : v + L * k;
  const heard = (side: number): Ear => {
    const ear = [W * 0.55 + side * 0.12, D * 0.7, H * 0.45] as const;
    const x = new Float64Array(n);
    const far = (p: readonly number[]): number =>
      Math.hypot(...p.map((v, i) => v - ear[i]!));
    const straight = far(src);
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (let c = -1; c <= 1; c++) {
          const bounces = Math.abs(a) + Math.abs(b) + Math.abs(c);
          if (bounces === 0 || bounces > 3) continue;
          const way = far([
            mirror(src[0], W, a),
            mirror(src[1], D, b),
            mirror(src[2], H, c),
          ]);
          const at = samples((way - straight) / 343 + pre);
          if (at < n)
            x[at]! +=
              0.8 * 0.5 * (straight / way) * (1 - damp * 0.4) ** bounces;
        }
    const from = samples(pre + 0.012);
    for (const [f, longer] of [
      [220, 1.15],
      [500, 1.05],
      [1100, 0.95],
      [2400, 0.8 - 0.25 * damp],
      [5000, 0.6 - 0.35 * damp],
    ] as const) {
      let v: Ear = new Float64Array(n);
      for (let i = from; i < n; i++) v[i] = rand() * 2 - 1;
      v = filtered(filtered(v, "band", f, 0.8), "band", f, 0.8);
      for (let i = from; i < n; i++) {
        const t = (i - from) / SR;
        x[i]! +=
          v[i]! *
          0.05 *
          Math.min(1, t / 0.02) *
          Math.exp((-6.908 * t) / (t60 * longer));
      }
    }
    return filtered(filtered(x, "high", 160), "low", 9000);
  };
  const out = { l: heard(-1), r: heard(1) };
  let e = 0;
  for (let i = 0; i < n; i++) e += out.l[i]! ** 2 + out.r[i]! ** 2;
  return each(out, (x) => x.map((v) => (v * Math.SQRT2) / Math.sqrt(e)));
}
/** `dry`, standing in a room. Each ear hears mostly its own side and some of the other. */
export function inRoom(dry: Sound, room: Sound, wet: number): Sound {
  const one = (own: Ear, other: Ear, answer: Ear): Ear => {
    const back = convolve(
      own.map((v, i) => v * 0.8 + other[i]! * 0.2),
      answer,
    );
    return own.map((v, i) => v + wet * back[i]!);
  };
  return { l: one(dry.l, dry.r, room.l), r: one(dry.r, dry.l, room.r) };
}

/** A hand laid over everything, from `a` seconds to `b`, as a player ends a piece. */
export const closed = (s: Sound, a: number, b: number): Sound =>
  each(s, (x) =>
    x.slice(0, samples(b)).map((v, i) => {
      const u = Math.min(1, Math.max(0, (i / SR - a) / (b - a)));
      return v * (0.5 + 0.5 * Math.cos(Math.PI * u)) ** 1.5;
    }),
  );

/** The first `seconds` of it, the last `fade` of them going to nothing. */
export const cut = (s: Sound, seconds: number, fade: number): Sound =>
  each(s, (x) => {
    const y = x.slice(0, samples(seconds));
    const f = samples(fade);
    for (let i = 0; i < f; i++)
      y[y.length - 1 - i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / f);
    return y;
  });

/** 32-bit float WAV, for the encoder. */
export function wav(s: Sound): Buffer {
  const n = s.l.length;
  const b = Buffer.alloc(44 + n * 8);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 8, 28);
  b.writeUInt16LE(8, 32);
  b.writeUInt16LE(32, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) {
    b.writeFloatLE(s.l[i]!, 44 + i * 8);
    b.writeFloatLE(s.r[i]!, 48 + i * 8);
  }
  return b;
}
