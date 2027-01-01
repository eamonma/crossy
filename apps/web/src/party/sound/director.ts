// The night's conductor: the one seeded random source every cue draws from, the governor that
// keeps a dense moment (letters landing all at once) from piling up, and the hand that remembers
// the last letter. Once the room has finished, nothing sounds over the piece until it has rung out. Pure; the
// player owns the clock and hands it `at`, seconds on the audio clock.
import { LASTS } from "@crossy/finish-sound";
import { rng } from "../../sound/dsp";
import { cues, freshHand, greet } from "./gilt";
import type { CueCtx, Play } from "./gilt";
import type { Moment } from "./moments";

export class Director {
  private readonly gates = new Map<string, number>();
  /** When the finish's piece is over. */
  private rungOut = -Infinity;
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
    if (at < this.rungOut) return [];
    if (m.k === "finish") this.rungOut = at + LASTS / 1000;
    return cues(m, at, this.ctx);
  }

  greet(at: number): Play[] {
    return greet(at);
  }
}
