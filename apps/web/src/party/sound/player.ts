// The TV's speaker: Gilt's sounds as Web Audio buffers, played through the sound prototype's mixer
// (a dry path and a small room into one stereo bus, then a soft safety curve and no compressor, so
// a quiet sound stays exactly as quiet as it was set). Works on a live AudioContext and on an
// OfflineAudioContext, which is how its renders are checked against the prototype's.
import { mixed } from "../../finishSound/piece";
import type { PieceFiles } from "../../finishSound/piece";
import { isStereo, roomResponse } from "./dsp";
import type { Sound } from "./dsp";
import { Director } from "./director";
import { SPACE } from "./gilt";
import type { Play, SoundName } from "./gilt";
import type { Moment, MomentKind } from "./moments";

/** How far ahead of now a moment is scheduled, so it lands on its sample and not a timer's whim. */
const LEAD = 0.03;
/** How long what is ringing takes to go when sound is turned off. */
const MUTE_S = 0.2;

/** A sound the player scheduled: what, when on the audio clock, and for which moment. */
export interface Scheduled {
  readonly name: string;
  readonly at: number;
  readonly moment: MomentKind | "greet" | "show";
}

/** A sound that was handed to the audio clock, for whoever may have to take it back. */
export interface Cue {
  /** Gone in so many seconds, or never begun. */
  fade(seconds: number): void;
}

const dbToGain = (d: number): number => 10 ** (d / 20);

/** The safety net on the way out: clean below about -4 dBFS, rounding off above it. */
function safetyCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(x);
    const knee = 0.62;
    const y =
      a <= knee
        ? a
        : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee)) * 0.96;
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

export class Player {
  readonly ctx: BaseAudioContext;
  /** Voices sounding at once before new ones are dropped. An offline render lifts it. */
  maxVoices = 90;
  private readonly buffers = new Map<string, AudioBuffer>();
  /** What the finish is made of, once it has come. Until then a finish is silent. */
  private piece: PieceFiles | null = null;
  private readonly volume: GainNode;
  private readonly dry: GainNode;
  private readonly room: GainNode;
  private readonly voices = new Set<{
    moment: Scheduled["moment"];
    src: AudioBufferSourceNode;
    start: number;
  }>();
  private readonly director = new Director();
  private readonly listeners = new Set<(s: Scheduled) => void>();
  private level: number;
  private muted = false;

  /** `volume` is the prototype's slider, 0 to 1; 0.8 is where it sat. The website's has none of Gilt's sounds and
   * is never asked for a moment. */
  constructor(
    ctx: BaseAudioContext,
    sounds: Partial<Record<SoundName, Sound>>,
    volume = 0.8,
  ) {
    this.ctx = ctx;
    this.level = volume;
    for (const [name, s] of Object.entries(sounds)) this.add(name, s);

    const bus = ctx.createGain();
    this.volume = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.curve = safetyCurve();
    shaper.oversample = "2x";
    bus.connect(this.volume).connect(shaper).connect(ctx.destination);
    this.applyVolume(0);

    const out = ctx.createGain();
    out.connect(bus);
    this.dry = ctx.createGain();
    this.dry.connect(out);
    this.room = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = this.buffer(
      roomResponse(ctx.sampleRate, { ...SPACE.room, seed: 20261214 }),
    );
    const wet = ctx.createGain();
    // The response has unit energy; a struck sound into it comes back about 12 dB down.
    wet.gain.value = dbToGain(SPACE.roomDb + 12);
    this.room.connect(convolver).connect(wet).connect(out);
  }

  /** Hear what the player schedules (the party TV's end-to-end check listens here). */
  subscribe(listener: (s: Scheduled) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** One more sound that it can play, by a name of its own: a show's (art/ending/sound). */
  add(name: string, sound: Sound | AudioBuffer): void {
    const isMade = sound instanceof Float32Array || "l" in sound;
    this.buffers.set(name, isMade ? this.buffer(sound) : sound);
  }
  has(name: string): boolean {
    return this.buffers.has(name);
  }
  /** How long after it is played a sound is heard, in seconds, as far as the browser says. */
  get delay(): number {
    return "outputLatency" in this.ctx
      ? Number(this.ctx.outputLatency) || 0
      : 0;
  }
  /** Play one that was added, `in` so many seconds. Null where it is not to be heard, or is not here yet. */
  cue({
    in: wait,
    ...p
  }: Pick<Play, "db" | "room"> & {
    readonly name: string;
    readonly in: number;
  }): Cue | null {
    if (this.muted || this.ctx.state !== "running") return null;
    return this.play({ ...p, at: this.ctx.currentTime + wait }, "show");
  }

  /** The finish's files are here. They are the same for every puzzle. */
  bring(piece: PieceFiles): void {
    this.piece = piece;
  }

  /** Sound a moment, `delay` seconds from now. */
  moment(m: Moment, delay = 0): void {
    if (this.muted) return;
    if (m.k === "finish") {
      if (this.piece === null) return;
      this.buffers.set("finish", this.buffer(mixed(this.piece, m.notes)));
    }
    const at = this.ctx.currentTime + LEAD + delay;
    for (const p of this.director.cues(m, at)) this.play(p, m.k);
  }

  /** The hello when sound comes on. */
  greet(): void {
    if (this.muted) return;
    for (const p of this.director.greet(this.ctx.currentTime + LEAD))
      this.play(p, "greet");
  }

  /** Off: what is waiting is dropped and what is ringing fades in a breath. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.cut(MUTE_S);
    this.applyVolume(0.03);
  }

  /** Drop every voice that has not started yet, and the finish and a show's `after` so many seconds though they have:
   * they would go on from their middle whenever sound came back. Tails already sounding ring out. */
  cut(after = 0): void {
    const now = this.ctx.currentTime;
    for (const v of this.voices)
      if (
        v.start > now + 0.005 ||
        v.moment === "finish" ||
        v.moment === "show"
      ) {
        try {
          v.src.stop(v.start > now + 0.005 ? 0 : now + after);
        } catch {
          // not started
        }
        this.voices.delete(v);
      }
  }

  private applyVolume(tau: number): void {
    // A slider's travel should sound even: square it.
    const g = this.muted ? 0 : this.level * this.level * 1.4;
    if (tau === 0) this.volume.gain.value = g;
    else this.volume.gain.setTargetAtTime(g, this.ctx.currentTime, tau);
  }

  private buffer(sound: Sound): AudioBuffer {
    const chans = isStereo(sound) ? [sound.l, sound.r] : [sound];
    const first = chans[0] as Float32Array;
    const buf = this.ctx.createBuffer(
      chans.length,
      first.length,
      this.ctx.sampleRate,
    );
    chans.forEach((c, i) =>
      buf.copyToChannel(c as Float32Array<ArrayBuffer>, i),
    );
    return buf;
  }

  private play(
    p: Omit<Play, "name"> & { readonly name: string },
    moment: Scheduled["moment"],
  ): Cue | null {
    const ctx = this.ctx;
    const buffer = this.buffers.get(p.name);
    if (buffer === undefined) return null;
    const at = Math.max(p.at, ctx.currentTime);
    // A room full of people can ask for a lot at once; past this the new voice is dropped.
    if (this.voices.size > this.maxVoices) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = p.rate ?? 1;
    let node: AudioNode = src;
    if (p.lp !== undefined) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = p.lp;
      lp.Q.value = 0.5;
      node = node.connect(lp);
    }
    const gain = ctx.createGain();
    const g = dbToGain(p.db);
    gain.gain.value = g;
    if (p.fade !== undefined) {
      const from = at + (p.fadeAt ?? 0);
      gain.gain.setValueAtTime(g, from);
      gain.gain.setTargetAtTime(0, from, p.fade / 4);
    }
    node = node.connect(gain);
    if (p.pan !== undefined && p.pan !== 0) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, p.pan));
      node = node.connect(pan);
    }
    node.connect(this.dry);
    if (p.room !== undefined) {
      const send = ctx.createGain();
      send.gain.value = dbToGain(p.room);
      node.connect(send).connect(this.room);
    }
    const voice = { moment, src, start: at };
    this.voices.add(voice);
    src.onended = () => {
      this.voices.delete(voice);
      gain.disconnect();
    };
    src.start(at);
    for (const l of this.listeners) l({ name: p.name, at, moment });
    return {
      fade(seconds) {
        const now = ctx.currentTime;
        gain.gain.setTargetAtTime(0, now, seconds / 4);
        src.stop(Math.max(now, at) + 2 * seconds);
      },
    };
  }
}
