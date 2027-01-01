// What is heard and when. What each sounds like is each app's own.
import type { Show, StageSound } from "@crossy/protocol/stage";
import { lengthOf } from "./scene";

export interface Heard {
  /** In ms. */
  readonly at: number;
  /** `home` is the quiet chord at the end, when everybody's colors return. */
  readonly sound: StageSound | "home";
  /** As midi has it. */
  readonly note?: number;
}

export const soundsOf = (show: Show): readonly Heard[] => [
  ...show.events.flatMap(({ at, sound, note }) =>
    sound === undefined
      ? []
      : [
          {
            at: Math.round(at * 1000),
            sound,
            ...(note !== undefined && { note }),
          },
        ],
  ),
  { at: lengthOf(show), sound: "home" },
];
