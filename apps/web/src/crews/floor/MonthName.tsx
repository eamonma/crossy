// The name of the month that has the light, large at the head of the floor, where the way back has the crew's: over any
// hand, clear of the page's own buttons, and never on a puzzle that shows through (floor.css). It goes with its light.
// For eyes alone: whoever cannot see it goes from month to month by a slider that says each (CrewFloor.tsx).
import { useLayoutEffect, useRef, useState } from "react";

export function MonthName({
  name,
  isOver,
}: {
  readonly name: string | null;
  /** Closer in there are puzzles behind it. */
  readonly isOver: boolean;
}) {
  const [last, setLast] = useState("");
  if (name !== null && name !== last) setLast(name);
  const line = useRef<HTMLSpanElement>(null);
  // A long one, "September 2025", is as large as there is room for. The first may be measured before its letters come.
  useLayoutEffect(() => {
    const fit = (): void => {
      const el = line.current;
      if (el === null) return;
      const room = el.parentElement!.clientWidth;
      el.style.scale = el.offsetWidth > room ? `${room / el.offsetWidth}` : "";
    };
    fit();
    void document.fonts?.ready.then(fit);
  }, [last, name]);
  return (
    <p
      className="crew-floor-month"
      data-on={name !== null || undefined}
      data-over={isOver || undefined}
      aria-hidden
    >
      <span>
        <span ref={line}>{last}</span>
      </span>
    </p>
  );
}
