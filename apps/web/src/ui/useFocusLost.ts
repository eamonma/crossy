// For something that comes and goes by itself and can be pressed: if it leaves with the focus on it, the
// caller hears, and puts the focus back on the board.
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

export function useFocusLost<T extends HTMLElement>(
  onFocusLost: (() => void) | undefined,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const lost = useRef(onFocusLost);
  lost.current = onFocusLost;
  // Before paint, while it is still on the page with its focus.
  useLayoutEffect(() => {
    const node = ref.current;
    return () => {
      if (node?.contains(document.activeElement) === true) lost.current?.();
    };
  }, []);
  return ref;
}
