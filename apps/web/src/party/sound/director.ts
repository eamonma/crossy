// The night's conductor: the one seeded random source every cue draws from, the governor that
// keeps a dense moment (letters landing all at once) from piling up, and the hand that remembers
// the last letter. Pure; the player owns the clock and hands it `at`, seconds on the audio clock.
import { rng } from "./dsp";
import { cues, freshHand, greet } from "./gilt";
import type { CueCtx, Play } from "./gilt";
import type { Moment } from "./moments";

export class Director {
  private readonly gates = new Map<string, number>();
  private readonly ctx: CueCtx = {
    // The prototype's director seeded its source with 8; the same seed gives the same night.
    rand: rng(8),
    gate: (key, gap, at) => {
      const last = this.gates.get(key) ?? -Infinity;
      if (at - last < gap) return false;
      this.gates.set(key, at);
      return true;
    },
    hand: freshHand(),
  };

  cues(m: Moment, at: number): Play[] {
    return cues(m, at, this.ctx);
  }

  greet(at: number): Play[] {
    return greet(at);
  }
}
