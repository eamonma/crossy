// Gilt's moments rendered to audio faster than real time, through the same player the TV plays
// them with, so a moment can be listened to, measured and checked against the sound prototype's
// render without a room. Browser only (an OfflineAudioContext); `wav` is pure.
import { readNotes } from "@crossy/finish-sound";
import { bringPiece } from "../../finishSound/piece";
import { buildGilt } from "./gilt";
import type { Moment } from "./moments";
import { Player } from "./player";

export interface Render {
  /** The file name: the moment it sounds. */
  name: string;
  /** Moments, each with its delay in seconds; empty for the greeting. */
  moments: readonly { m: Moment; delay: number }[];
  greet?: boolean;
}

const at0 = (m: Moment): { m: Moment; delay: number } => ({ m, delay: 0 });
const key = (over: Partial<Extract<Moment, { k: "key" }>>): Moment => ({
  k: "key",
  i: 0,
  x: 0,
  erase: false,
  over: false,
  words: 0,
  first: false,
  ...over,
});

/** A five by five with no black square finishes. */
const FINISH: Moment = {
  k: "finish",
  notes: readNotes({ cols: 5, rows: 5, blocks: new Set() }),
};

/** Where square `cell` sits across a fifteen-wide board, as the study and the prototype place it. */
const col = (cell: number): number => ((cell % 15) / 14) * 2 - 1;

/** One hand typing a word, then three hands at once, each finishing a word: the sound study's
 * letters, from `t` seconds, numbering letters from `i`. */
function hands(t: number, i: number): { m: Moment; delay: number }[] {
  const out: { m: Moment; delay: number }[] = [];
  [0, 0.22, 0.4, 0.63, 0.82].forEach((dt, j) =>
    out.push({
      m: key({ i: i++, x: col(16 + j), words: j === 4 ? 1 : 0 }),
      delay: t + dt,
    }),
  );
  for (const [start, pace, n, cell] of [
    [2.1, 0.19, 6, 48],
    [2.25, 0.23, 5, 110],
    [2.4, 0.17, 6, 170],
  ] as const)
    for (let j = 0; j < n; j++)
      out.push({
        m: key({ i: i++, x: col(cell + j), words: j === n - 1 ? 1 : 0 }),
        delay: t + start + j * pace * (1 + 0.13 * Math.sin(j * 2.1 + cell)),
      });
  return out.sort((a, b) => a.delay - b.delay);
}

/** Six letters erased, six typed back, the last filling a word: the sound study's correction. */
function correction(t: number, i: number): { m: Moment; delay: number }[] {
  const out: { m: Moment; delay: number }[] = [];
  for (let j = 0; j < 6; j++)
    out.push({
      m: key({ i: i++, x: col(40 - j), erase: true }),
      delay: t + j * 0.13,
    });
  for (let j = 0; j < 6; j++)
    out.push({
      m: key({ i: i++, x: col(35 + j), words: j === 5 ? 1 : 0 }),
      delay: t + 1.3 + j * 0.2,
    });
  return out;
}

export const RENDERS: readonly Render[] = [
  { name: "greet", moments: [], greet: true },
  { name: "arrive", moments: [at0({ k: "arrive", order: 2, blink: true })] },
  { name: "leave", moments: [at0({ k: "leave", order: 1 })] },
  { name: "letter-first", moments: [at0(key({ first: true }))] },
  { name: "letter", moments: [at0(key({ i: 5 }))] },
  { name: "letter-fills-word", moments: [at0(key({ i: 6, words: 1 }))] },
  { name: "letter-fills-two-words", moments: [at0(key({ i: 7, words: 2 }))] },
  { name: "letter-erased", moments: [at0(key({ i: 3, erase: true, x: 1 }))] },
  {
    name: "letter-over-another",
    moments: [at0(key({ i: 4, over: true, x: -1 }))],
  },
  { name: "vote-opens", moments: [at0({ k: "voteOpen" })] },
  { name: "ballot", moments: [at0({ k: "ballot", n: 2 })] },
  {
    name: "vote-passes",
    moments: [
      at0({ k: "votePass" }),
      { m: { k: "mark", x: -0.5, n: 0 }, delay: 0.16 },
      { m: { k: "mark", x: 0, n: 1 }, delay: 0.26 },
      { m: { k: "mark", x: 0.5, n: 2 }, delay: 0.36 },
    ],
  },
  { name: "finish", moments: [at0(FINISH)] },
  // A few moments together, as the sound study hears them.
  {
    name: "arrivals",
    moments: [0, 1.2, 2.4, 3.6, 4.8].map((delay, order) => ({
      m: { k: "arrive", order, blink: order === 0 },
      delay,
    })),
  },
  { name: "letters", moments: hands(0, 1) },
  {
    name: "letters-corrected-then-a-leave",
    moments: [...correction(0, 1), { m: { k: "leave", order: 1 }, delay: 3.3 }],
  },
  {
    name: "vote",
    moments: [
      at0({ k: "voteOpen" }),
      { m: { k: "ballot", n: 2 }, delay: 1.6 },
      { m: { k: "ballot", n: 3 }, delay: 2.5 },
      { m: { k: "ballot", n: 4 }, delay: 3.2 },
      { m: { k: "votePass" }, delay: 3.2 },
      ...[51, 113, 170, 198].map((cell, n) => ({
        m: { k: "mark", x: col(cell), n } as Moment,
        delay: 3.36 + n * 0.1,
      })),
    ],
  },
];

/** A run of letters from `t`, `pace` seconds apart, the last filling `words` words. */
function run(
  t: number,
  i: number,
  cell: number,
  n: number,
  pace: number,
  words = 1,
): { m: Moment; delay: number }[] {
  return Array.from({ length: n }, (_, j) => ({
    m: key({ i: i + j, x: col(cell + j), words: j === n - 1 ? words : 0 }),
    delay: +(t + j * pace * (1 + 0.15 * Math.sin(j * 1.7 + cell))).toFixed(3),
  }));
}

const evening: { m: Moment; delay: number }[] = [
  { m: { k: "arrive", order: 0, blink: true }, delay: 1 },
  { m: { k: "arrive", order: 1, blink: true }, delay: 4 },
  { m: { k: "arrive", order: 2, blink: true }, delay: 7.5 },
  { m: { k: "arrive", order: 3, blink: false }, delay: 8.1 },
  { m: key({ i: 0, x: col(0), first: true }), delay: 10.5 },
  ...run(10.72, 1, 1, 4, 0.21),
  ...hands(13, 5),
  { m: key({ i: 33, x: col(62), over: true }), delay: 17.5 },
  ...correction(19, 34),
  { m: { k: "leave", order: 3 }, delay: 23.5 },
  { m: key({ i: 46, x: col(90) }), delay: 40 },
  ...run(40.4, 47, 91, 5, 0.24),
  ...run(42.6, 52, 120, 4, 0.3),
  { m: { k: "voteOpen" }, delay: 46 },
  { m: { k: "ballot", n: 2 }, delay: 47.6 },
  { m: { k: "ballot", n: 3 }, delay: 48.5 },
  { m: { k: "ballot", n: 4 }, delay: 49.2 },
  { m: { k: "votePass" }, delay: 49.2 },
  ...[51, 113, 170, 198].map((cell, n) => ({
    m: { k: "mark", x: col(cell), n } as Moment,
    delay: +(49.36 + n * 0.1).toFixed(2),
  })),
  ...run(52, 56, 140, 5, 0.22),
  ...run(54.6, 61, 180, 4, 0.26),
  ...run(57.2, 65, 200, 3, 0.25, 2),
  { m: FINISH, delay: 58.2 },
];

/** An evening in miniature, about 70 seconds: people arriving one by one and two together, a
 * word, three people typing at once, a letter over another's and a run of erasures, someone
 * leaving, a quiet stretch heard as silence, a vote called and carried with its marks,
 * the last words and the finish. For hearing Gilt as one piece rather than a set of sounds. */
export const EVENING: Render = {
  name: "evening",
  moments: evening.sort((a, b) => a.delay - b.delay),
};

/** The prototype's offline level: its volume slider set so the master gain is exactly 1. */
export const UNITY = Math.sqrt(1 / 1.4);

/** One render: the moments from the start, then seven seconds for the bell to ring out. */
export async function renderMoments(
  r: Render,
  sampleRate = 44100,
): Promise<{ l: Float32Array; r: Float32Array }> {
  const last = Math.max(0, ...r.moments.map((m) => m.delay));
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil((last + 7) * sampleRate),
    sampleRate,
  );
  const player = new Player(ctx, buildGilt(sampleRate), UNITY);
  player.maxVoices = Infinity;
  player.bring(await bringPiece(ctx));
  if (r.greet === true) player.greet();
  for (const { m, delay } of r.moments) player.moment(m, delay);
  const out = await ctx.startRendering();
  return { l: out.getChannelData(0), r: out.getChannelData(1) };
}

/** Integrated loudness in LUFS (ITU-R BS.1770-4): K-weighted, in 400 ms blocks every 100 ms,
 * gated at -70 LUFS and then 10 LU under the blocks that pass. How two renders are level-matched.
 * `gated: false` reads the whole clip ungated, steadier for one short sound in a long silence. */
export function loudness(
  l: Float32Array,
  r: Float32Array,
  sr: number,
  gated = true,
): number {
  const weigh = (x: Float32Array): Float64Array => {
    // The head's shelf, then the highpass under speech: BS.1770's two stages, at any rate.
    const stage = (
      v: Float64Array,
      b: readonly number[],
      a: readonly number[],
    ): Float64Array => {
      const out = new Float64Array(v.length);
      let x1 = 0;
      let x2 = 0;
      let y1 = 0;
      let y2 = 0;
      for (let i = 0; i < v.length; i++) {
        const x0 = v[i] as number;
        const y =
          (b[0] as number) * x0 +
          (b[1] as number) * x1 +
          (b[2] as number) * x2 -
          (a[1] as number) * y1 -
          (a[2] as number) * y2;
        x2 = x1;
        x1 = x0;
        y2 = y1;
        y1 = y;
        out[i] = y;
      }
      return out;
    };
    let K = Math.tan((Math.PI * 1681.974450955533) / sr);
    let Q = 0.7071752369554196;
    const vh = 10 ** (3.999843853973347 / 20);
    const vb = vh ** 0.4996667741545416;
    let a0 = 1 + K / Q + K * K;
    const shelf = stage(
      Float64Array.from(x),
      [
        (vh + (vb * K) / Q + K * K) / a0,
        (2 * (K * K - vh)) / a0,
        (vh - (vb * K) / Q + K * K) / a0,
      ],
      [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
    );
    K = Math.tan((Math.PI * 38.13547087602444) / sr);
    Q = 0.5003270373238773;
    a0 = 1 + K / Q + K * K;
    return stage(
      shelf,
      [1, -2, 1],
      [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
    );
  };
  const wl = weigh(l);
  const wr = weigh(r);
  const block = Math.round(sr * 0.4);
  const step = Math.round(sr * 0.1);
  const powers: number[] = [];
  for (let at = 0; at + block <= wl.length; at += step) {
    let sum = 0;
    for (let i = at; i < at + block; i++)
      sum += (wl[i] as number) ** 2 + (wr[i] as number) ** 2;
    powers.push(sum / block);
  }
  const lufs = (p: number): number => -0.691 + 10 * Math.log10(p);
  if (!gated) {
    let sum = 0;
    for (let i = 0; i < wl.length; i++)
      sum += (wl[i] as number) ** 2 + (wr[i] as number) ** 2;
    return lufs(sum / wl.length);
  }
  const mean = (ps: readonly number[]): number =>
    ps.reduce((a, b) => a + b, 0) / Math.max(1, ps.length);
  const loud = powers.filter((p) => lufs(p) > -70);
  const gate = lufs(mean(loud)) - 10;
  return lufs(mean(loud.filter((p) => lufs(p) > gate)));
}

/** 16-bit stereo PCM, the samples clipped at full scale. */
export function wav(
  l: Float32Array,
  r: Float32Array,
  sampleRate: number,
): Uint8Array {
  const bytes = new Uint8Array(44 + l.length * 4);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + l.length * 4, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, l.length * 4, true);
  const clip = (v: number): number => Math.max(-1, Math.min(1, v)) * 32767;
  for (let i = 0; i < l.length; i++) {
    view.setInt16(44 + i * 4, clip(l[i] as number), true);
    view.setInt16(46 + i * 4, clip(r[i] as number), true);
  }
  return bytes;
}
