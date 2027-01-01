// What a show sounds like on one screen, through whatever player it has: the TV's own, or the website's (webSound.ts).
// Nothing is fetched or made without a player that is heard.
import { useCallback, useEffect, useRef } from "react";
import type { Player } from "../../../party/sound/player";
import { useReducedMotion } from "../../../ui/settings/useReducedMotion";
import { useEnding, useEndingShow } from "../EndingProvider";
import type { Speaker } from "./speaker";

/** `player` is null while nothing is to be heard. Says whether the show has just come home to its chord. */
export function useShowSound(player: Player | null): () => boolean {
  const show = useEndingShow();
  const { staged, shows } = useEnding();
  // Less motion has no clock, and so no sounds.
  const reduced = useReducedMotion();
  const speaker = useRef<Speaker | null>(null);
  useEffect(() => {
    if (player === null || show === null || staged === null || reduced) return;
    let gone = false;
    let off = (): void => {};
    void Promise.all([import("./load"), import("./speaker")]).then(
      ([{ bringSounds }, { Speaker }]) => {
        if (gone) return;
        void bringSounds(player, staged.sounds);
        const made = new Speaker(player, staged.sounds);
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
  }, [player, show, staged, reduced]);
  const isPlaying = shows === "playing";
  useEffect(() => {
    if (isPlaying) return () => speaker.current?.end();
    return;
  }, [isPlaying]);
  return useCallback(() => speaker.current?.isHome === true, []);
}
