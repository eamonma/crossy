// Gilt's moments rendered to audio faster than real time, through the same player the TV plays
// them with, so a moment can be listened to, measured and checked against the sound prototype's
// render without a room. Browser only (an OfflineAudioContext); `wav` is pure.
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
  { name: "quiet", moments: [at0({ k: "doze" })] },
  { name: "quiet-ends", moments: [at0({ k: "wake", eyes: true })] },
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
  { name: "finish", moments: [at0({ k: "finish" })] },
];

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
  if (r.greet === true) player.greet();
  for (const { m, delay } of r.moments) player.moment(m, delay);
  const out = await ctx.startRendering();
  return { l: out.getChannelData(0), r: out.getChannelData(1) };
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
