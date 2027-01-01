// Where a show's sounds go: what it asks of whoever plays them, and the website's own. A party TV's is its player
// (party/sound/player.ts), which no other screen uses.
import { channels, roomResponse } from "../../../sound/dsp";
import type { Sound } from "../../../sound/dsp";

/** A sound that was handed to the audio clock, for whoever may have to take it back. */
export interface Cue {
  /** Gone in so many seconds, or never begun. */
  fade(seconds: number): void;
}
export interface Cued {
  readonly name: string;
  /** In so many seconds. */
  readonly in: number;
  /** How loud, against the sound as it was made. */
  readonly db: number;
  /** How much of it goes to the room, in dB against itself. */
  readonly room?: number;
}
export interface Outlet {
  readonly ctx: BaseAudioContext;
  /** How long after it is played a sound is heard, in seconds, as far as the browser says. */
  readonly delay: number;
  add(name: string, sound: Sound): void;
  has(name: string): boolean;
  /** Play one that was added. Null where it is not to be heard, or is not here yet. */
  cue(one: Cued): Cue | null;
}

export const delayOf = (ctx: BaseAudioContext): number =>
  "outputLatency" in ctx ? Number(ctx.outputLatency) || 0 : 0;

const loud = (db: number): number => 10 ** (db / 20);
/** As loud as the TV's are on a TV. */
const LOUD = 0.9;
/** The small room that the TV's sounds are in (party/sound/gilt.ts), and how much louder it comes back than it goes. */
export const ROOM = {
  t60: 0.42,
  lp: 6200,
  preDelay: 0.006,
  early: 0.5,
  seed: 20261231,
};
const ROOM_DB = 6;
const CLOSE_S = 0.2;

export class WebOutlet implements Outlet {
  private readonly sounds = new Map<string, AudioBuffer>();
  private readonly out: GainNode;
  private readonly room: GainNode;
  private isClosed = false;

  constructor(readonly ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = LOUD;
    this.out.connect(ctx.destination);
    this.room = ctx.createGain();
    this.room.gain.value = loud(ROOM_DB);
    const walls = ctx.createConvolver();
    walls.buffer = this.buffer(roomResponse(ctx.sampleRate, ROOM));
    this.room.connect(walls).connect(this.out);
  }

  get delay(): number {
    return delayOf(this.ctx);
  }
  add(name: string, sound: Sound): void {
    this.sounds.set(name, this.buffer(sound));
  }
  has(name: string): boolean {
    return this.sounds.has(name);
  }
  cue({ name, in: wait, db, room }: Cued): Cue | null {
    const { ctx } = this;
    const buffer = this.sounds.get(name);
    if (buffer === undefined || this.isClosed || ctx.state !== "running")
      return null;
    const at = ctx.currentTime + wait;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const hand = ctx.createGain();
    hand.gain.value = loud(db);
    source.connect(hand).connect(this.out);
    if (room !== undefined) {
      const send = ctx.createGain();
      send.gain.value = loud(room);
      hand.connect(send).connect(this.room);
    }
    source.onended = () => hand.disconnect();
    source.start(at);
    return {
      fade(seconds) {
        const now = ctx.currentTime;
        hand.gain.setTargetAtTime(0, now, seconds / 4);
        source.stop(Math.max(now, at) + 2 * seconds);
      },
    };
  }

  /** Nothing more is heard from it, and what sounds is gone in a breath. */
  close(): void {
    this.isClosed = true;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, CLOSE_S / 4);
    setTimeout(() => this.out.disconnect(), 2000 * CLOSE_S);
  }

  private buffer(sound: Sound): AudioBuffer {
    const sides = channels(sound);
    const buffer = this.ctx.createBuffer(
      sides.length,
      sides[0]!.length,
      this.ctx.sampleRate,
    );
    sides.forEach((side, i) =>
      buffer.copyToChannel(side as Float32Array<ArrayBuffer>, i),
    );
    return buffer;
  }
}
