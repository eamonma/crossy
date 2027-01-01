// The one way out of an ending while it plays: a quiet button in the row over the board, and Escape. Where the ending
// has sounds, the switch for them stands beside it. While the finish
// waits for the ending the room's own keys wait too, so a letter somebody was still typing starts nothing.
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Copy } from "@crossy/copy/web";
import { useEnding, useEndingShow } from "./EndingProvider";
import { setSoundOn, useSoundSwitch } from "./sound/webSound";

/** Somewhere that has its own use for a key: a panel that is open over the room, or a field. */
const ELSEWHERE = "[role=dialog], [role=menu], input, textarea, select";

export function SkipEnding() {
  const show = useEndingShow();
  const { shows, staged } = useEnding();
  const button = useRef<HTMLButtonElement>(null);
  const playing = shows === "playing";
  useEffect(() => {
    if (show === null) return;
    show.onKey = (e) => {
      const { shows, again } = show.view();
      const playing = shows === "playing";
      if (!playing && !show.holds) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest(ELSEWHERE) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (playing && e.key === "Escape") show.skip();
      else if (again || e.key === "Tab" || at?.closest("button, a")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    return () => {
      show.onKey = null;
    };
  }, [show]);
  if (!playing || show === null) return null;
  return (
    <div className="ending-skip">
      {staged !== null && !staged.held && <SoundSwitch />}
      <Button
        ref={button}
        variant="secondary"
        size="sm"
        aria-keyshortcuts="Escape"
        onClick={() => {
          // The keyboard goes back to the board, not to nowhere.
          if (document.activeElement === button.current)
            button.current
              ?.closest(".er-room")
              ?.querySelector<HTMLElement>(".er-board")
              ?.focus({ preventScroll: true });
          show.skip();
        }}
      >
        {Copy.solve.ending.skip}
      </Button>
    </div>
  );
}

/** It says what a press does, and so how things are. */
function SoundSwitch() {
  const on = useSoundSwitch();
  if (on === null) return null;
  const { soundOff, soundOn } = Copy.solve.ending;
  return (
    <Button
      variant="secondary"
      size="sm"
      data-ending-sound={on ? "on" : "off"}
      onClick={() => setSoundOn(!on)}
    >
      {on ? soundOff : soundOn}
    </Button>
  );
}
