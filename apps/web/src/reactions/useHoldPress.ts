// A reaction button that a tap sends once and a hold streams (the finish spam, PROTOCOL.md §9).
// The press itself sends the tap's frame, so a tap is that frame and nothing more; held, the same
// press streams the ramp (spam.ts) on the square the first frame landed on, until it is let go
// anywhere. A keyboard activation is a click with no press, and sends one. Without `hold` a button
// is a plain click, as before the spam.
import { useRef } from "react";
import type React from "react";
import { HoldStream } from "./spam";

/** How a held reaction sends: its first frame (returning the square it landed on, or null when
 * the room's rate cap held it), and each frame after on that square. */
export interface ReactionHold {
  first(emoji: string): number | null;
  again(emoji: string, cell: number, count: number): boolean;
}

export interface HoldPressHandlers {
  onPointerDown: (e: React.PointerEvent) => void;
  onClick: (e: React.MouseEvent) => void;
}

export function useHoldPress(
  hold: ReactionHold | undefined,
  tap: (emoji: string) => void,
): (emoji: string) => HoldPressHandlers {
  // A press already sent the tap's frame: the click that follows it sends nothing.
  const pressed = useRef(false);
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const tapRef = useRef(tap);
  tapRef.current = tap;

  return (emoji) => ({
    onPointerDown: (e) => {
      const h = holdRef.current;
      if (h === undefined || e.button !== 0) return;
      pressed.current = true;
      let cell: number | null = null;
      // The stream outlives the button: a fan closes on its first frame and takes the button
      // with it, so the stream ends on a release anywhere, never on this node's unmount.
      new HoldStream((count) => {
        if (cell === null) {
          cell = h.first(emoji);
          return cell !== null;
        }
        return h.again(emoji, cell, count);
      }).start();
    },
    onClick: (e) => {
      if (pressed.current && e.detail !== 0) {
        pressed.current = false;
        return;
      }
      pressed.current = false;
      tapRef.current(emoji);
    },
  });
}
