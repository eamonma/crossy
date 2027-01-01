// What a show sounds like on one screen, through whatever outlet it has: the TV's own, or the website's (webSound.ts).
// Nothing is fetched or made without a outlet that is heard.
import { useEffect, useRef } from "react";
import type { Outlet } from "./outlet";
import { useReducedMotion } from "../../../ui/settings/useReducedMotion";
import { useEnding, useEndingShow } from "../EndingProvider";
import type { Speaker } from "./speaker";

/** `outlet` is null while nothing is to be heard. What is heard takes the place of the finish's piece, which
 * EndingShow.sounds says to whoever plays that. */
export function useShowSound(outlet: Outlet | null): void {
  const show = useEndingShow();
  const { staged, shows } = useEnding();
  // Less motion has no clock, and so no sounds.
  const reduced = useReducedMotion();
  const speaker = useRef<Speaker | null>(null);
  useEffect(() => {
    if (outlet === null || show === null || staged === null || reduced) return;
    let gone = false;
    let off = (): void => {};
    void Promise.all([import("./load"), import("./speaker")]).then(
      ([{ bringSounds }, { Speaker }]) => {
        if (gone) return;
        void bringSounds(outlet, staged.sounds);
        const made = new Speaker(outlet, staged.sounds, () => show.sounds());
        speaker.current = made;
        off = show.onFrame(() => made.tick(staged.ms));
      },
      // The line is down: the show plays without them.
      () => {},
    );
    return () => {
      gone = true;
      off();
      speaker.current?.end();
      speaker.current = null;
    };
  }, [outlet, show, staged, reduced]);
  const isPlaying = shows === "playing";
  useEffect(() => {
    if (isPlaying) return () => speaker.current?.end();
    return;
  }, [isPlaying]);
}
