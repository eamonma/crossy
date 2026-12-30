// Glazed clay on clay, made here from sums: no recordings. Every slab is one struck plate, a few tones
// that are not in tune with each other and gone in a tenth of a second, on the scale the party TV rings on
// (C D E G A). A run of slabs is thinned, so it is heard as a run and not as something breaking. Off until
// asked for, and remembered on this device.
import type { Told } from "./world";

const KEY = "crossy.crew.sound";
const SCALE = [523.25, 587.33, 659.26, 783.99, 880];
/** The most heard at once, and the least time between two. */
const VOICES = 14;
const APART = 0.028;

type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined =>
  typeof localStorage === "undefined" ? undefined : localStorage;

export function readSound(store: Store | undefined = local()): boolean {
  try {
    return store?.getItem(KEY) === "on";
  } catch {
    return false;
  }
}
export function writeSound(
  on: boolean,
  store: Store | undefined = local(),
): void {
  try {
    store?.setItem(KEY, on ? "on" : "off");
  } catch {
    // A browser that cannot remember is quiet again next time.
  }
}

/** A tone of a struck plate: how many times the note, how loud, and seconds to fade. */
type Tone = readonly [number, number, number];

export class Sound {
  private audio: {
    readonly ctx: AudioContext;
    readonly out: AudioNode;
    readonly slab: readonly AudioBuffer[];
    readonly heavy: readonly AudioBuffer[];
    readonly tick: readonly AudioBuffer[];
    readonly small: readonly AudioBuffer[];
    readonly bell: readonly AudioBuffer[];
    readonly puck: readonly AudioBuffer[];
    readonly brass: readonly AudioBuffer[];
  } | null = null;
  private last = 0;
  private voices = 0;

  constructor(private on: boolean) {}

  /** From a press, the only time a browser lets a page start to sound. */
  start(): void {
    if (!this.on) return;
    this.audio ??= make();
    if (this.audio.ctx.state !== "running")
      void this.audio.ctx.resume().catch(() => undefined);
  }

  /** The bell on the crew's table rings, or is laid down. */
  set(on: boolean): void {
    if (!on) this.thud(0.3);
    this.on = on;
    if (!on) return;
    this.start();
    this.play("bell", 0, 0.5, 0);
  }

  /** What each puzzle sounds is a note of its own, and so is each animal. */
  hear(told: Told): void {
    switch (told.what) {
      case "press":
        return this.play("slab", told.slab.number, 0.16 + 0.35 * told.force);
      case "rock":
        return this.play("slab", told.slab.number, 0.16 + 0.17 * told.force);
      case "land":
        return this.play("heavy", told.slab.number, 0.35 + 0.9 * told.force, 0);
      case "lift":
        return this.play("slab", told.slab.number, 0.3);
      case "night":
        return this.play("slab", told.shown, 0.22);
      case "foot":
      case "joint":
      case "bump":
      case "stood":
        return this.play(
          "small",
          told.kind.length,
          0.1 + 0.25 * told.force,
          0.02,
        );
    }
  }
  /** One square goes in. Each person in a puzzle has a note of their own. */
  square(who: number): void {
    this.play("tick", who, 0.16, 0.045);
  }
  /** Air hockey (hockey/): a mallet hits the glass, that meets the wall, comes off a post, or is in. */
  puck(force: number): void {
    this.play("puck", 0, 0.12 + 0.6 * force, 0.02);
  }
  /** Each side of the rink has a note of its own. */
  rink(force: number, side: number): void {
    this.play("slab", side + 1, 0.08 + 0.42 * force);
  }
  post(force: number): void {
    this.play("brass", 0, 0.2 + 0.4 * force, 0);
  }
  goal(): void {
    this.play("bell", 0, 0.6, 0);
  }
  /** Something heavy meets something that does not give, or gives way to it. */
  thud(loud: number): void {
    this.play("heavy", 0, loud, 0.05);
  }

  private play(
    kind: "slab" | "heavy" | "tick" | "small" | "bell" | "puck" | "brass",
    note: number,
    loud: number,
    apart = APART,
  ): void {
    if (!this.on || this.audio === null) return;
    const { ctx, out } = this.audio;
    const now = ctx.currentTime;
    if (now - this.last < apart || this.voices >= VOICES) return;
    this.last = now;
    const source = ctx.createBufferSource();
    const notes = this.audio[kind];
    source.buffer = notes[note % notes.length]!;
    source.playbackRate.value = 1 + (Math.random() - 0.5) * 0.012;
    const gain = ctx.createGain();
    gain.gain.value = loud;
    source.connect(gain).connect(out);
    this.voices += 1;
    source.onended = () => (this.voices -= 1);
    source.start();
  }

  close(): void {
    void this.audio?.ctx.close().catch(() => undefined);
    this.audio = null;
  }
}

function make() {
  const ctx = new AudioContext({ latencyHint: "interactive" });
  const press = ctx.createDynamicsCompressor();
  press.threshold.value = -20;
  press.ratio.value = 5;
  const out = ctx.createGain();
  out.gain.value = 0.34;
  out.connect(press).connect(ctx.destination);
  const struck = (
    times: number,
    seconds: number,
    tones: readonly Tone[],
    knock: number,
    dull: number,
  ) => SCALE.map((f) => plate(ctx, f * times, seconds, tones, knock, dull));
  return {
    ctx,
    out,
    slab: struck(
      1,
      0.3,
      [
        [1, 1, 0.075],
        [1.73, 0.5, 0.05],
        [2.41, 0.3, 0.032],
        [3.6, 0.14, 0.018],
      ],
      0.24,
      1500,
    ),
    heavy: struck(
      0.5,
      0.5,
      [
        [1, 1, 0.11],
        [1.52, 0.55, 0.075],
        [2.35, 0.26, 0.04],
        [0.5, 0.5, 0.06],
      ],
      0.5,
      700,
    ),
    // An animal, which is small and hollow.
    small: struck(
      2,
      0.16,
      [
        [1, 1, 0.035],
        [1.61, 0.4, 0.02],
        [2.7, 0.16, 0.012],
      ],
      0.2,
      2600,
    ),
    // It has one note, so there is one to make.
    bell: [
      plate(
        ctx,
        SCALE[3]! * 3,
        0.95,
        [
          [1, 1, 0.24],
          [1.004, 0.6, 0.2],
          [2.74, 0.34, 0.1],
          [5.2, 0.12, 0.04],
        ],
        0.12,
        3200,
      ),
    ],
    // A mallet on the glass is the lowest thing here, and a post the brightest but for the bell.
    puck: [
      plate(
        ctx,
        SCALE[0]! * 0.63,
        0.3,
        [
          [1, 1, 0.06],
          [1.52, 0.55, 0.045],
          [2.35, 0.26, 0.03],
        ],
        0.5,
        1100,
      ),
    ],
    brass: [
      plate(
        ctx,
        SCALE[3]! * 3,
        0.5,
        [
          [1, 1, 0.14],
          [2.74, 0.34, 0.07],
        ],
        0.1,
        3200,
      ),
    ],
    tick: struck(
      1.5,
      0.07,
      [
        [1, 1, 0.014],
        [2.1, 0.25, 0.008],
      ],
      0.1,
      2200,
    ),
  };
}

/** One struck piece of clay: its tones, and the knock of the thing that struck it. */
function plate(
  ctx: AudioContext,
  note: number,
  seconds: number,
  tones: readonly Tone[],
  knock: number,
  dull: number,
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.round(seconds * rate);
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  const open = 1 - Math.exp((-2 * Math.PI * dull) / rate);
  let low = 0;
  for (let i = 0; i < length; i += 1) {
    const t = i / rate;
    let v = 0;
    for (const [times, loud, fade] of tones)
      v +=
        loud * Math.exp(-t / fade) * Math.sin(2 * Math.PI * note * times * t);
    low += open * ((Math.random() * 2 - 1) * Math.exp(-t / 0.006) - low);
    const edge = Math.min(1, t / 0.0012) * Math.min(1, (length - i) / 400);
    data[i] = (v * 0.42 + low * knock * 2) * edge;
  }
  return buffer;
}
