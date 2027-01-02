// Whether something in a panel can be seen now, for what is said somewhere else only while it can't.
import { useEffect, useState } from "react";

/** True for nothing at all, and where the browser cannot say. */
export function useInSight(element: HTMLElement | null): boolean {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    setSeen(true);
    if (element === null || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((entries) =>
      setSeen(entries.at(-1)!.isIntersecting),
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, [element]);
  return seen;
}
