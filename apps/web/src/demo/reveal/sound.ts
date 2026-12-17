// Prototype only (`?demo=reveal`). The reveal in Gilt, the party's sound, with nothing new built:
// the finish's own swell (the gold's C made to sing, rising as the cube of its time for 0.95 s)
// rises through the beat and peaks as the name lands; the gold bell lands it on C, an octave over
// home with home under it, as the finish lands; the closing line rings home once, quietly. Played
// through a plain mixer, not the TV's Player, whose cues belong to the room's moments.
import { loadSounds } from "../../party/sound/build";
import type { Sound } from "../../party/sound/dsp";
import type { SoundName } from "../../party/sound/gilt";
import type { Cue } from "./sequence";

const PLAYS: Record<
  Cue,
  readonly { name: SoundName; at: number; db: number }[]
> = {
  rise: [{ name: "swell", at: 0, db: -8 }],
  land: [
    { name: "bell_c6", at: 0, db: -7 },
    { name: "bell_c5", at: 0.005, db: -10 },
  ],
  close: [
    { name: "bell_g4", at: 0, db: -16 },
    { name: "bell_c5", at: 0.16, db: -14 },
  ],
};

export class RevealSound {
  private buffers: Partial<Record<SoundName, AudioBuffer>> = {};
  private readonly out: GainNode;

  private constructor(readonly ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(ctx.destination);
  }

  /** Open the audio from a gesture and build Gilt's sounds (in a worker, about a second). */
  static async open(): Promise<RevealSound> {
    const ctx = new AudioContext({ latencyHint: "interactive" });
    await ctx.resume().catch(() => {});
    const s = new RevealSound(ctx);
    const sounds = await loadSounds(ctx.sampleRate);
    for (const [name, sound] of Object.entries(sounds) as [SoundName, Sound][])
      s.buffers[name] = s.buffer(sound);
    return s;
  }

  play(cue: Cue): void {
    const now = this.ctx.currentTime + 0.02;
    for (const p of PLAYS[cue]) {
      const buf = this.buffers[p.name];
      if (buf === undefined) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 10 ** (p.db / 20);
      src.connect(g).connect(this.out);
      src.start(now + p.at);
      src.onended = () => g.disconnect();
    }
  }

  close(): void {
    void this.ctx.close();
  }

  private buffer(sound: Sound): AudioBuffer {
    const chans = sound instanceof Float32Array ? [sound] : [sound.l, sound.r];
    const first = chans[0]!;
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
}
