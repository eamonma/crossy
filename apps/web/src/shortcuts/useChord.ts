// One chord, listened for while the calling component is mounted, wherever focus is: a text field
// too. It is taken in the capture phase, like ⌘K and ⌘/, so nothing on the page sees the press.
// A held key runs it once. The hook knows the chord it is given and nothing of what it is for.
import { useEffect, useRef } from "react";
import { isMacPlatform, matchesChord, type Chord } from "./chords";

export function useChord(chord: Chord, run: () => void): void {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    const mac = isMacPlatform(navigator.userAgent);
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!matchesChord(e, chord, mac)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) live.current();
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [chord]);
}
