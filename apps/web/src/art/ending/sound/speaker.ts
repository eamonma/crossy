// A show's sounds by the show's own clock. At each of its frames what comes next is handed to the audio clock a little
// ahead, so a sound is on its moment though a frame is late, and a page that shows no frames makes no sound.
import type { Heard } from "@crossy/stage";
import type { Cue, Player } from "../../../party/sound/player";
import { KIT } from "./kit";
import { nameOf } from "./load";

/** How far ahead of the picture a sound is handed over, in ms, and how late it may still begin. */
const AHEAD_MS = 220;
const LATE_MS = 120;
const FADE_S = 0.14;
/** The chord is under everything that went before it. */
const HOME_DB = -4;

export class Speaker {
  private next = 0;
  private last = -1;
  private cues: Cue[] = [];
  private homeAt = -Infinity;
  private isHeard = false;

  constructor(
    private readonly player: Pick<Player, "cue" | "delay">,
    private readonly sounds: readonly Heard[],
    /** Its first sound is on its way to be heard. */
    private readonly began: () => void,
  ) {}

  /** The show is `ms` in. */
  tick(ms: number): void {
    if (ms < this.last) this.next = 0;
    this.last = ms;
    const { player, sounds } = this;
    // Through a speaker that is slow to sound, what is seen now was to be sent a while ago.
    const slow = player.delay * 1000;
    for (; this.next < sounds.length; this.next += 1) {
      const one = sounds[this.next]!;
      const left = one.at - ms;
      if (left > AHEAD_MS + slow) break;
      if (left < -LATE_MS) continue;
      const isHome = one.sound === "home";
      const cue = player.cue({
        name: nameOf(one),
        in: Math.max(0, left - slow) / 1000,
        db: isHome ? HOME_DB : 0,
        ...(one.sound !== "home" && { room: KIT[one.sound].room }),
      });
      if (cue === null) continue;
      if (!this.isHeard) this.began();
      this.isHeard = true;
      this.cues.push(cue);
      if (isHome) this.homeAt = performance.now();
    }
  }

  /** It is over, or was ended before its time. One that came home rings out. */
  end(): void {
    if (performance.now() - this.homeAt > 2000)
      for (const cue of this.cues) cue.fade(FADE_S);
    this.cues = [];
    this.next = 0;
    this.last = -1;
  }
}
