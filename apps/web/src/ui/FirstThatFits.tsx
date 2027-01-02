// One line said as fully as its place has room for. The ways to say it go from the fullest to the shortest, and the
// first that fits is the one that shows, so a line gets shorter by words and never by a cut in the middle of them. Only
// the last may have something in it that gives way by itself.
//
// Measured before paint, in direct DOM writes, as a clue is fitted in its band (ui/Clues.tsx).
import { Children, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Show the first of `place`'s children that it holds. The rest are out of the page for everybody. */
export function fitFirst(place: HTMLElement): void {
  const ways = [...place.children] as HTMLElement[];
  for (const [i, way] of ways.entries()) {
    for (const other of ways) other.hidden = other !== way;
    if (i === ways.length - 1 || place.scrollWidth <= place.clientWidth) return;
  }
}

export function FirstThatFits({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (place.current !== null) fitFirst(place.current);
  });
  useLayoutEffect(() => {
    const el = place.current;
    if (el === null) return;
    const resize = new ResizeObserver(() => fitFirst(el));
    resize.observe(el);
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) fitFirst(el);
    });
    return () => {
      live = false;
      resize.disconnect();
    };
  }, []);
  return (
    <div
      ref={place}
      className={cn("min-w-0 flex-1 overflow-hidden", className)}
    >
      {/* As an array, which leaves out a way that is not there. */}
      {Children.toArray(children).map((way, i) => (
        <div key={i} hidden={i > 0}>
          {way}
        </div>
      ))}
    </div>
  );
}
