// A list that lies across, in the strip of wall under the poster's plate, so that no part of it is over the
// words. The arrows along it go left and right as well as up and down.
import type { KeyboardEvent, WheelEvent } from "react";

export const ACROSS = {
  side: "bottom",
  align: "start",
  // In line with the plate's edge.
  alignOffset: -7,
  sideOffset: 11,
  // As much of the strip as there is.
  collisionPadding: { top: 0, right: 12, bottom: 0, left: 12 },
  "aria-orientation": "horizontal",
  // A wheel that goes up and down moves the list along.
  onWheel: (e: WheelEvent<HTMLElement>): void => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX))
      e.currentTarget
        .querySelector("[data-across]")
        ?.scrollBy({ left: e.deltaY });
  },
  onKeyDown: (e: KeyboardEvent<HTMLElement>): void => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const all = [
      ...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitemradio]"),
    ];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[
      at === -1 ? 0 : Math.max(0, Math.min(all.length - 1, at + step))
    ]?.focus();
  },
} as const;
